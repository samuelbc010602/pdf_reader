import io
import json
import re
from urllib.parse import urlparse

from celery.result import AsyncResult
from flask import Blueprint, current_app, jsonify, request
from flask_login import current_user
from pypdf import PdfReader
from werkzeug.security import generate_password_hash

from celery_app import celery
from config import TERMS_VERSION
from document_store import save_pdf
from mail_i18n import normalize_language
from rate_limit import allow, client_ip, too_many
from signing_service.branches import send_contract_task

signature_bp = Blueprint("signature", __name__)

MAX_SIGNERS = 20
MAX_TITLE_LENGTH = 200
MAX_FIELD_LENGTH = 254
SIGN_METHODS = ("eid", "mail")
MAX_ROLE_LENGTH = 60
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")

# Contracts per hour (each one sends mails, so this caps mail volume).
GUEST_SENDS_PER_HOUR = 10
USER_SENDS_PER_HOUR = 30


def _error(message, status=400):
    return jsonify({"error": message}), status


def _flag(name, default="false"):
    return str(request.form.get(name, default)).lower() in ("true", "1", "yes")


def _valid_email(value):
    return isinstance(value, str) and len(value) <= MAX_FIELD_LENGTH and bool(EMAIL_RE.match(value))


def _app_base_url():
    """
    Base URL for the links in mails (signing page, guest dashboard).
    FRONTEND_BASE_URL when configured (server). Otherwise (demo from this
    Mac behind a tunnel) the page's Origin, but only if it is the host the
    request actually came in on (or localhost): a forged Origin must never
    turn mails from eidasign into links to another site.
    """
    configured = current_app.config.get("FRONTEND_BASE_URL")
    if configured:
        return configured.rstrip("/")

    origin = request.headers.get("Origin") or ""
    origin_host = urlparse(origin).netloc.lower()
    request_host = (request.headers.get("X-Forwarded-Host") or request.host or "").lower()
    if origin_host and (
        origin_host == request_host
        or origin_host.split(":")[0] in ("localhost", "127.0.0.1")
    ):
        return origin.rstrip("/")
    return None


def _readable_pdf(pdf_bytes):
    """None if the PDF can be opened and has pages, else a reason."""
    if not pdf_bytes.startswith(b"%PDF-"):
        return "The uploaded file is not a valid PDF."
    try:
        reader = PdfReader(io.BytesIO(pdf_bytes))
        if reader.is_encrypted and not reader.decrypt(""):
            return "The PDF is password protected. Please upload it without a password."
        if len(reader.pages) == 0:
            return "The PDF has no pages."
    except Exception:
        return "The PDF could not be read. It may be damaged."
    return None


@signature_bp.post("/send_contract")
def send_contract():
    logged_in = current_user.is_authenticated

    # Every contract sends mails: cap how many a visitor can start.
    if logged_in:
        if not allow("send-user", current_user.user_id, USER_SENDS_PER_HOUR, 3600):
            return too_many("You have sent many contracts in a short time. Please wait a while.")
    elif not allow("send-ip", client_ip(), GUEST_SENDS_PER_HOUR, 3600):
        return too_many("Too many contracts sent from your network. Please wait a while or log in.")

    pdf = request.files.get("pdf")
    if not pdf:
        return _error("No PDF file was provided.")

    # Sender: the account when logged in (never taken from the form, so
    # nobody can send in someone else's name or into their dashboard).
    if logged_in:
        name = current_user.name or current_user.mail
        mail = current_user.mail
        user_id = current_user.user_id
        language = normalize_language(getattr(current_user, "language", None))
    else:
        name = (request.form.get("name") or "").strip()
        mail = (request.form.get("sender_email") or request.form.get("mail") or "").strip().lower()
        user_id = None
        language = normalize_language(request.form.get("language"))
        if not _valid_email(mail):
            return _error("Please provide a valid email address.")
        name = name or mail
        # Guests have no account (no signup acceptance): they accept the
        # Terms of Service + Data Processing Agreement in the send dialog.
        if (request.form.get("accept_terms") or "").lower() != "true":
            return _error("You must accept the Terms of Service and the Data Processing Agreement.")
    if len(name) > MAX_FIELD_LENGTH:
        return _error("The sender name is too long.")

    title = (request.form.get("title") or "").strip()
    if not title:
        return _error("The document needs a title.")
    if len(title) > MAX_TITLE_LENGTH:
        return _error(f"The title can be at most {MAX_TITLE_LENGTH} characters.")

    try:
        signers = json.loads(request.form.get("signers") or "[]")
    except json.JSONDecodeError:
        return _error("Invalid signer list.")
    if not isinstance(signers, list) or not signers:
        return _error("Add at least one signer.")
    if len(signers) > MAX_SIGNERS:
        return _error(f"At most {MAX_SIGNERS} signers per contract.")

    cleaned, seen = [], set()
    for signer in signers:
        if not isinstance(signer, dict):
            return _error("Invalid signer list.")
        signer_name = str(signer.get("name") or "").strip()
        signer_mail = str(signer.get("mail") or "").strip().lower()
        if not signer_name or not signer_mail:
            return _error("Each signer needs a name and email.")
        if len(signer_name) > MAX_FIELD_LENGTH:
            return _error("A signer name is too long.")
        if not _valid_email(signer_mail):
            return _error(f"Invalid email address: {signer_mail[:80]}")
        if signer_mail in seen:
            return _error("Each signer needs a different email address.")
        seen.add(signer_mail)
        # Optional role from a template's signing setup ("Landlord", "Tenant").
        signer_role = str(signer.get("role") or "").strip()
        if len(signer_role) > MAX_ROLE_LENGTH:
            return _error("A signer role can be at most 60 characters.")
        cleaned.append({"name": signer_name, "mail": signer_mail, "role": signer_role or None})
    signers = cleaned

    sign_method = request.form.get("sign_method") or "eid"
    if sign_method not in SIGN_METHODS:
        return _error("Unknown signing method.")

    llm_check = _flag("llm_check")
    llm_signing_prompt = (request.form.get("llm_signing_prompt") or "").strip() if llm_check else None
    if llm_check and not llm_signing_prompt:
        return _error("LLM signing instructions are required.")
    if llm_signing_prompt and len(llm_signing_prompt) > 10000:
        return _error("The LLM signing instructions can be at most 10,000 characters.")

    reminders_enabled = _flag("reminders_enabled", "true")
    try:
        reminder_interval_days = min(max(int(request.form.get("reminder_interval_days", 3)), 1), 14)
    except (TypeError, ValueError):
        reminder_interval_days = 3

    app_base_url = _app_base_url()
    if not app_base_url:
        return _error("This request did not come from the eidasign site.", 403)

    # Senders without an account get a link to a single-contract dashboard.
    guest_access_email = mail if (_flag("guest_access") and not logged_in) else None

    # Optional password signers must enter on the signing page. Only the
    # hash leaves this request (never the password itself, e.g. via Celery).
    signer_password = request.form.get("signer_password") or ""
    signer_password_hash = None
    if signer_password:
        if len(signer_password) < 6:
            return _error("The signer password must be at least 6 characters.")
        if len(signer_password) > 200:
            return _error("The signer password is too long.")
        signer_password_hash = generate_password_hash(signer_password)

    # Store the PDF encrypted in the database (never on local disk). Celery
    # only receives the reference; the contract id is linked in the task.
    pdf_bytes = pdf.read()
    problem = _readable_pdf(pdf_bytes)
    if problem:
        return _error(problem)

    try:
        pdf_path = save_pdf(pdf_bytes, "original")
    except Exception as exc:
        print(f"Could not store uploaded PDF: {exc}", flush=True)
        return _error("Could not store the PDF.", 500)

    try:
        task = send_contract_task.delay(
            pdf_path,
            title,
            name,
            mail,
            sign_method,
            signers,
            _flag("ordering_matters"),
            str(_flag("signSamePdf")),
            str(_flag("waitForPdfApproval")),
            llm_signing_prompt,
            llm_check,
            _flag("sanity_check", "true"),
            guest_access_email=guest_access_email,
            app_base_url=app_base_url,
            language=language,
            user_id=user_id,
            reminders_enabled=reminders_enabled,
            reminder_interval_days=reminder_interval_days,
            notify_sender=_flag("notify_sender", "true"),
            signer_password_hash=signer_password_hash,
            terms_version=TERMS_VERSION,
        )
    except Exception as exc:
        # Queue unreachable (Redis down): tell the user instead of an HTML 500.
        print(f"Could not queue send_contract: {exc}", flush=True)
        return _error("The signing service is temporarily unavailable. Please try again in a minute.", 503)

    return jsonify({
        "status": "accepted",
        "message": "Signing process started.",
        "task_id": task.id
    }), 202


@signature_bp.get("/signing_status/<task_id>")
def signing_status(task_id):
    task = AsyncResult(task_id, app=celery)

    if not task.ready():
        result = None
    elif task.failed():
        # Never send exception objects or internals to the browser.
        result = {"error": "Sending failed. Please try again."}
    else:
        result = task.result

    return jsonify({
        "task_id": task_id,
        "celery_status": task.state,
        "result": result,
    }), 200
