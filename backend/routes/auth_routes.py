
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

import hashlib
import re
import secrets
import threading

from config import TERMS_VERSION
from database import (
    get_connection,
    execute_query,
    delete_user_account,
    create_password_reset,
    consume_password_reset,
)
from mail_i18n import SUPPORTED_LANGUAGES, normalize_language
from rate_limit import allow, client_ip, too_many

MIN_PASSWORD_LENGTH = 12
MAX_FIELD_LENGTH = 254
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")

# Checked when an e-mail has no account, so a login takes as long whether or
# not the account exists (no account enumeration by timing).
_DUMMY_HASH = generate_password_hash("not-a-real-password", method="scrypt")


auth_bp = Blueprint("auth", __name__)


# Lightweight user object for Flask-Login.
# No SQLAlchemy model is needed.
class User(UserMixin):

    def __init__(self, user_id, name, mail, password_hash, language="en", session_version=0):
        self.user_id = user_id
        self.name = name
        self.mail = mail
        self.password_hash = password_hash
        self.language = normalize_language(language)
        self.session_version = session_version or 0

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

    def get_id(self):
        # Stored in the session and the remember cookie. Old cookies carry an
        # old version and are rejected by load_user.
        return f"{self.user_id}:{self.session_version}"


def get_user_by_id(user_id):
    with closing(get_connection()) as conn:
        with conn.cursor() as cursor:
            cursor.execute("""
                SELECT user_id, name, mail, password_hash, language, session_version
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
                SELECT user_id, name, mail, password_hash, language, session_version
                FROM users
                WHERE lower(mail) = lower(%s)
                ORDER BY user_id
                LIMIT 1;
            """, (email,))

            row = cursor.fetchone()

    if not row:
        return None

    return User(*row)


# Flask-Login retrieves the user from the session using this function.
@login_manager.user_loader
def load_user(session_id):
    try:
        user_id, _, version = str(session_id).partition(":")
        user = get_user_by_id(int(user_id))
    except (ValueError, TypeError):
        return None
    if not user or not version or int(version) != user.session_version:
        return None
    return user


def bump_session_version(user_id):
    """Sign out every session and remember-me cookie of this user."""
    execute_query(
        "UPDATE users SET session_version = session_version + 1 WHERE user_id = %s;",
        (user_id,),
    )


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

    # The Terms of Service + Data Processing Agreement must be accepted; the
    # accepted version and time are stored as proof (GDPR art. 28).
    if data.get("accept_terms") is not True:
        return jsonify(error="You must accept the Terms of Service and the Data Processing Agreement."), 400

    if not allow("register-ip", client_ip(), limit=10, window=3600):
        return too_many()

    if len(email) > MAX_FIELD_LENGTH or not EMAIL_RE.match(email):
        return jsonify(error="Please enter a valid email address."), 400

    if len(username) > MAX_FIELD_LENGTH:
        return jsonify(error="The name is too long."), 400

    if len(password) < MIN_PASSWORD_LENGTH:
        return jsonify(error=f"The password must be at least {MIN_PASSWORD_LENGTH} characters."), 400

    if get_user_by_email(email):
        return jsonify(error="Email is already registered"), 409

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
                            language,
                            terms_version,
                            terms_accepted_at
                        )
                        VALUES (%s, %s, %s, %s, %s, NOW())
                        RETURNING user_id;
                    """, (
                        username,
                        email,
                        password_hash,
                        language,
                        TERMS_VERSION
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

    email = email.strip().lower()

    if not allow("login-ip", client_ip(), limit=30, window=900) or not allow(
        "login-account", email, limit=10, window=900
    ):
        return too_many("Too many login attempts. Please wait 15 minutes and try again.")

    user = get_user_by_email(email)

    if not user:
        check_password_hash(_DUMMY_HASH, password)
        return jsonify(error="Invalid email or password"), 401

    if not check_password_hash(user.password_hash, password):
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

    bump_session_version(current_user.user_id)
    session.clear()
    logout_user()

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

    if len(email) > MAX_FIELD_LENGTH or not EMAIL_RE.match(email):
        return jsonify(error="Enter a valid email address"), 400

    if not check_password_hash(current_user.password_hash, password):
        return jsonify(error="Current password is incorrect"), 403

    # Clear message before the unique index (lower(mail)) would refuse it.
    taken = execute_query(
        "SELECT 1 FROM users WHERE lower(mail) = lower(%s) AND user_id <> %s",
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

    _renew_sessions(current_user.user_id)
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

    _renew_sessions(current_user.user_id)
    return jsonify(message="Password changed")


@auth_bp.post("/profile/delete")
@login_required
def delete_account():
    """Delete the account and all its data (GDPR right to erasure)."""
    data = request.get_json(silent=True) or {}
    password = data.get("password", "")

    if not isinstance(password, str) or not check_password_hash(current_user.password_hash, password):
        return jsonify(error="Current password is incorrect"), 403

    user_id = current_user.user_id
    if not delete_user_account(user_id):
        return jsonify(
            error="You have contracts that are still being signed. Wait until they are finished before deleting your account."
        ), 409

    session.clear()
    logout_user()
    return jsonify(message="Account deleted")


def _renew_sessions(user_id):
    """
    After a password or e-mail change: sign out every other session and
    remember-me cookie, but keep this browser signed in.
    """
    bump_session_version(user_id)
    user = get_user_by_id(user_id)
    login_user(user, remember=True, fresh=True)


# --------------------------------------------------
# Forgot password
# --------------------------------------------------

RESET_TOKEN_MINUTES = 60
RESET_GENERIC_MESSAGE = "If an account exists for this email, we have sent a link to reset the password."


def _hash_reset_token(token):
    return hashlib.sha256(token.encode()).hexdigest()


def _send_reset_mail(email, base_url):
    """Runs in a background thread, so the response time does not reveal
    whether the account exists."""
    from api_handlers.gmail_handle import send_password_reset

    try:
        user = get_user_by_email(email)
        if not user:
            return
        token = secrets.token_urlsafe(32)
        create_password_reset(user.user_id, _hash_reset_token(token), RESET_TOKEN_MINUTES)
        send_password_reset(
            user.mail,
            user.name,
            f"{base_url}/reset-password/{token}?lang={getattr(user, 'language', 'en')}",
            language=getattr(user, "language", "en"),
        )
    except Exception as exc:
        print(f"Password reset mail failed: {exc}", flush=True)


@auth_bp.post("/password/forgot")
def forgot_password():
    from routes.signatures_routes import _app_base_url

    data = request.get_json(silent=True) or {}
    email = data.get("mail", "")
    if not isinstance(email, str):
        return jsonify(error="Invalid input"), 400
    email = email.strip().lower()
    if len(email) > MAX_FIELD_LENGTH or not EMAIL_RE.match(email):
        return jsonify(error="Please enter a valid email address."), 400

    if not allow("forgot-ip", client_ip(), limit=10, window=3600):
        return too_many()

    base_url = _app_base_url()
    if not base_url:
        return jsonify(error="This request did not come from the eidasign site."), 403

    # At most 3 mails per address per hour; beyond that, answer the same
    # way without sending (no inbox flooding, no account enumeration).
    if allow("forgot-mail", email, limit=3, window=3600):
        threading.Thread(target=_send_reset_mail, args=(email, base_url), daemon=True).start()

    return jsonify(message=RESET_GENERIC_MESSAGE)


@auth_bp.post("/password/reset")
def reset_password():
    data = request.get_json(silent=True) or {}
    token = data.get("token", "")
    password = data.get("password", "")
    if not isinstance(token, str) or not isinstance(password, str) or not token or len(token) > 128:
        return jsonify(error="This reset link is invalid or has expired."), 400

    if not allow("reset-ip", client_ip(), limit=20, window=3600):
        return too_many()

    if len(password) < MIN_PASSWORD_LENGTH:
        return jsonify(error=f"The password must be at least {MIN_PASSWORD_LENGTH} characters."), 400

    user_id = consume_password_reset(
        _hash_reset_token(token),
        generate_password_hash(password, method="scrypt"),
    )
    if not user_id:
        return jsonify(error="This reset link is invalid or has expired."), 400

    # Every old session and remember-me cookie was revoked (session_version).
    session.clear()
    return jsonify(message="Your password has been changed. You can now log in.")

