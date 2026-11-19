
from flask import Flask
from flask_cors import CORS

from extensions import login_manager, csrf

from extensions import csrf

app = Flask(__name__)

app.config.from_object("config")

CORS(
    app,
    supports_credentials=True,
    origins=["http://localhost:5177"]
)

# Initialize Flask extensions
login_manager.init_app(app)
csrf.init_app(app)

# Register routes
from routes.auth_routes import auth_bp
from routes.signatures_routes import signature_bp
from routes.dashboard_routes import dashboard_bp
from routes.contract_access_routes import contract_access_bp
from database import (
    ensure_guest_access_schema,
    ensure_signer_history_schema,
    ensure_language_schema,
    ensure_reminder_schema,
    ensure_folder_schema,
)

app.register_blueprint(dashboard_bp, url_prefix="/api/dashboard")
app.register_blueprint(contract_access_bp, url_prefix="/api/contract-access")

app.register_blueprint(auth_bp, url_prefix="/api")
app.register_blueprint(signature_bp, url_prefix="/api")

# Exempt signature endpoints from CSRF
csrf.exempt(signature_bp)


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


if __name__ == "__main__":
    app.run(debug=True)
