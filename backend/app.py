
import os

from flask import Flask, jsonify, request

from health import health_status
from flask_cors import CORS
from flask_wtf.csrf import CSRFError
from werkzeug.exceptions import HTTPException

from extensions import login_manager, csrf

from extensions import csrf

app = Flask(__name__)

app.config.from_object("config")

# Uploads are held in memory before being encrypted into the database.
# (Assigned, not setdefault: Flask already defines the key as None.)
app.config["MAX_CONTENT_LENGTH"] = 25 * 1024 * 1024

CORS(
    app,
    supports_credentials=True,
    origins=os.getenv("CORS_ORIGINS", "http://localhost:5177").split(","),
)

# Initialize Flask extensions
login_manager.init_app(app)
csrf.init_app(app)

# Register routes
from routes.auth_routes import auth_bp
from routes.signatures_routes import signature_bp
from routes.dashboard_routes import dashboard_bp
from routes.contract_access_routes import contract_access_bp
from routes.signer_routes import signer_bp
from routes.access_gate import access_bp
from database import (
    ensure_guest_access_schema,
    ensure_signer_history_schema,
    ensure_language_schema,
    ensure_reminder_schema,
    ensure_folder_schema,
    ensure_signing_link_schema,
    ensure_security_schema,
    ensure_legal_schema,
    ensure_password_reset_schema,
)

app.register_blueprint(dashboard_bp, url_prefix="/api/dashboard")


@app.get("/api/health")
def health():
    """Monitoring: database, Redis and the Celery heartbeat (health.py)."""
    status = health_status()
    response = jsonify(status)
    response.headers["Cache-Control"] = "no-store"
    return response, 200 if status["ok"] else 503
app.register_blueprint(contract_access_bp, url_prefix="/api/contract-access")

app.register_blueprint(auth_bp, url_prefix="/api")
app.register_blueprint(signature_bp, url_prefix="/api")
# Signing page for signers (/sign/<token>). CSRF protected: use apiFetch.
app.register_blueprint(signer_bp, url_prefix="/api/sign")
# Saved templates (a user's own reusable PDFs).
from routes.template_routes import template_bp
app.register_blueprint(template_bp, url_prefix="/api/templates")
# Private-link access for the hosted demo (no-op without DEMO_ACCESS_TOKEN).
app.register_blueprint(access_bp)

# All POST endpoints, /api/send_contract included, require the CSRF token
# (src/api.js apiFetch sends it), so other sites cannot submit them.


# --------------------------------------------------
# JSON errors and response headers for the API
# --------------------------------------------------

@app.errorhandler(CSRFError)
def csrf_error(error):
    return jsonify(error="Your session expired. Please reload the page and try again."), 400


@app.errorhandler(413)
def too_large(error):
    return jsonify(error="The file is too large (max 25 MB)."), 413


@app.errorhandler(HTTPException)
def http_error(error):
    # API callers always get JSON (pages are served by the frontend).
    if request.path.startswith("/api/"):
        return jsonify(error=error.description or error.name), error.code
    return error


@login_manager.unauthorized_handler
def unauthorized():
    return jsonify(error="Please log in."), 401


@app.after_request
def security_headers(response):
    if request.path.startswith("/api/"):
        # Contract data must not be cached by browsers or proxies.
        response.headers.setdefault("Cache-Control", "no-store")
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    return response


# Guest contracts (no account) need a nullable owner + the token table.
try:
    ensure_guest_access_schema()
except Exception as exc:
    print(f"[WARN] Could not apply guest access schema: {exc}", flush=True)

# Signing history columns (timestamps per step, resend counters).
try:
    ensure_signer_history_schema()
except Exception as exc:
    print(f"[WARN] Could not apply signing history schema: {exc}", flush=True)

# Site language per user / mail language per contract.
try:
    ensure_language_schema()
except Exception as exc:
    print(f"[WARN] Could not apply language schema: {exc}", flush=True)

# Automatic reminders + sender notifications.
try:
    ensure_reminder_schema()
except Exception as exc:
    print(f"[WARN] Could not apply reminder schema: {exc}", flush=True)

# Dashboard folders.
try:
    ensure_folder_schema()
except Exception as exc:
    print(f"[WARN] Could not apply folder schema: {exc}", flush=True)

# Unique e-mail per account + revocable sessions.
try:
    ensure_security_schema()
except Exception as exc:
    print(f"[WARN] Could not apply security schema: {exc}", flush=True)

# Saved templates.
try:
    from template_store import ensure_templates_schema
    ensure_templates_schema()
except Exception as exc:
    print(f"[WARN] Could not apply templates schema: {exc}", flush=True)

# "Forgot password" tokens.
try:
    ensure_password_reset_schema()
except Exception as exc:
    print(f"[WARN] Could not apply password reset schema: {exc}", flush=True)

# Terms / DPA acceptance per user.
try:
    ensure_legal_schema()
except Exception as exc:
    print(f"[WARN] Could not apply legal schema: {exc}", flush=True)

# Signing page links + optional signer password.
try:
    ensure_signing_link_schema()
except Exception as exc:
    print(f"[WARN] Could not apply signing link schema: {exc}", flush=True)

# Encrypted temporary PDFs (document_store.py).
try:
    from document_store import ensure_documents_schema
    ensure_documents_schema()
except Exception as exc:
    print(f"[WARN] Could not apply documents schema: {exc}", flush=True)


if __name__ == "__main__":
    # Never run with the debugger where others can reach the app.
    app.run(debug=os.getenv("FLASK_DEBUG", "1") == "1")
