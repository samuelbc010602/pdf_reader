
from flask import Blueprint, jsonify, request, session
from flask_login import (
    UserMixin,
    login_user,
    logout_user,
    current_user,
    login_required
)
from flask_wtf.csrf import generate_csrf
from werkzeug.security import ( generate_password_hash,check_password_hash )

from contextlib import closing
from psycopg2.errors import UniqueViolation
from extensions import login_manager, csrf

from database import get_connection, execute_query
from mail_i18n import SUPPORTED_LANGUAGES, normalize_language

MIN_PASSWORD_LENGTH = 12


auth_bp = Blueprint("auth", __name__)


# Lightweight user object for Flask-Login.
# No SQLAlchemy model is needed.
class User(UserMixin):

    def __init__(self, user_id, name, mail, password_hash, language="en"):
        self.user_id = user_id
        self.name = name
        self.mail = mail
        self.password_hash = password_hash
        self.language = normalize_language(language)

    def to_json(self):
        return {
            "user_id": self.user_id,
            "name": self.name,
            "mail": self.mail,
            "language": self.language,
        }

    @property
    def id(self):
        return str(self.user_id)


def get_user_by_id(user_id):
    with closing(get_connection()) as conn:
        with conn.cursor() as cursor:
            cursor.execute("""
                SELECT user_id, name, mail, password_hash, language
                FROM users
                WHERE user_id = %s;
            """, (user_id,))

            row = cursor.fetchone()

    if not row:
        return None

    return User(*row)


def get_user_by_email(email):
    with closing(get_connection()) as conn:
        with conn.cursor() as cursor:
            cursor.execute("""
                SELECT user_id, name, mail, password_hash, language
                FROM users
                WHERE mail = %s;
            """, (email,))

            row = cursor.fetchone()

    if not row:
        return None

    return User(*row)


# Flask-Login retrieves the user from the session using this function.
@login_manager.user_loader
def load_user(user_id):
    try:
        return get_user_by_id(int(user_id))
    except (ValueError, TypeError):
        return None


@auth_bp.get("/csrf")
def get_csrf():
    return jsonify(csrf_token=generate_csrf())


@auth_bp.post("/register")
def register():

    data = request.get_json(silent=True) or {}

    email = data.get("mail", "")
    username = data.get("name", "")
    password = data.get("password", "")

    if not all(
        isinstance(value, str)
        for value in [email, username, password]
    ):
        return jsonify(error="Invalid input"), 400

    email = email.strip().lower()
    username = username.strip()
    # The language the site was shown in while registering.
    language = normalize_language(data.get("language"))

    if not email or not username or not password:
        return jsonify(error="All fields are required"), 400

    password_hash = generate_password_hash(
        password,
        method="scrypt"
    )

    try:
        with closing(get_connection()) as conn:
            with conn:
                with conn.cursor() as cursor:
                    cursor.execute("""
                        INSERT INTO users (
                            name,
                            mail,
                            password_hash,
                            language
                        )
                        VALUES (%s, %s, %s, %s)
                        RETURNING user_id;
                    """, (
                        username,
                        email,
                        password_hash,
                        language
                    ))

                    user_id = cursor.fetchone()[0]

    except UniqueViolation:
        return jsonify(error="Email is already registered"), 409

    return jsonify(
        message="Account created",
        user_id=user_id
    ), 201


@auth_bp.post("/login")
def login():

    data = request.get_json(silent=True) or {}

    email = data.get("mail", "")
    password = data.get("password", "")

    if not isinstance(email, str) or not isinstance(password, str):
        return jsonify(error="Invalid email or password"), 400

    # "Remember me" is on unless the client explicitly turns it off.
    remember = data.get("remember", True) is not False

    user = get_user_by_email(email.strip().lower())

    if not user or not check_password_hash(
        user.password_hash,
        password
    ):
        return jsonify(error="Invalid email or password"), 401

    # Clear previous anonymous session state.
    session.clear()

    login_user(user, remember=remember, fresh=True)
    session.permanent = True

    return jsonify(message="Logged in")


@auth_bp.get("/me")
@login_required
def me():
    return jsonify(current_user.to_json())


@auth_bp.post("/logout")
@login_required
def logout():

    logout_user()
    session.clear()

    return jsonify(message="Logged out")



# --------------------------------------------------
# Profile
# --------------------------------------------------

@auth_bp.get("/profile")
@login_required
def get_profile():
    return jsonify(
        **current_user.to_json(),
        languages=list(SUPPORTED_LANGUAGES),
    )


@auth_bp.patch("/profile")
@login_required
def update_profile():
    """Change name and/or site language (also used for new contract mails)."""
    data = request.get_json(silent=True) or {}
    updates = {}

    if "name" in data:
        name = data.get("name")
        if not isinstance(name, str) or not name.strip():
            return jsonify(error="Name cannot be empty"), 400
        if len(name.strip()) > 254:
            return jsonify(error="Name is too long"), 400
        updates["name"] = name.strip()

    if "language" in data:
        if data.get("language") not in SUPPORTED_LANGUAGES:
            return jsonify(error="Unsupported language"), 400
        updates["language"] = data["language"]

    if not updates:
        return jsonify(error="Nothing to update"), 400

    assignments = ", ".join(f"{field} = %s" for field in updates)
    execute_query(
        f"UPDATE users SET {assignments} WHERE user_id = %s",
        (*updates.values(), current_user.user_id),
    )

    return jsonify(get_user_by_id(current_user.user_id).to_json())


@auth_bp.post("/profile/email")
@login_required
def change_email():
    """Change the login email. Requires the current password."""
    data = request.get_json(silent=True) or {}
    email = data.get("mail", "")
    password = data.get("password", "")

    if not isinstance(email, str) or not isinstance(password, str):
        return jsonify(error="Invalid input"), 400

    email = email.strip().lower()

    if "@" not in email or len(email) > 254:
        return jsonify(error="Enter a valid email address"), 400

    if not check_password_hash(current_user.password_hash, password):
        return jsonify(error="Current password is incorrect"), 403

    # users.mail has no UNIQUE constraint, so check explicitly.
    taken = execute_query(
        "SELECT 1 FROM users WHERE mail = %s AND user_id <> %s",
        (email, current_user.user_id),
        fetchone=True,
    )
    if taken:
        return jsonify(error="Email is already registered"), 409

    try:
        execute_query(
            "UPDATE users SET mail = %s WHERE user_id = %s",
            (email, current_user.user_id),
        )
    except UniqueViolation:
        return jsonify(error="Email is already registered"), 409

    return jsonify(get_user_by_id(current_user.user_id).to_json())


@auth_bp.post("/profile/password")
@login_required
def change_password():
    data = request.get_json(silent=True) or {}
    current_password = data.get("current_password", "")
    new_password = data.get("new_password", "")

    if not isinstance(current_password, str) or not isinstance(new_password, str):
        return jsonify(error="Invalid input"), 400

    if not check_password_hash(current_user.password_hash, current_password):
        return jsonify(error="Current password is incorrect"), 403

    if len(new_password) < MIN_PASSWORD_LENGTH:
        return jsonify(
            error=f"The new password must be at least {MIN_PASSWORD_LENGTH} characters"
        ), 400

    execute_query(
        "UPDATE users SET password_hash = %s WHERE user_id = %s",
        (generate_password_hash(new_password, method="scrypt"), current_user.user_id),
    )

    return jsonify(message="Password changed")
