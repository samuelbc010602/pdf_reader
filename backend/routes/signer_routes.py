"""
Signing page API for signers (no account): /api/sign/<token>/...

The token comes from the link in the signer's mail (signing_service/
signer_links.py). If the sender set a password, the signer must unlock the
link first; the unlock is remembered in the (signed) Flask session.

  GET  /api/sign/<token>          page state (stage, title, sender, ...)
  POST /api/sign/<token>/unlock   {"password": "..."}
  GET  /api/sign/<token>/pdf      the PDF to sign
  POST /api/sign/<token>/submit   multipart "pdf": the signed PDF
  POST /api/sign/<token>/renew    expired link: mail a new link to the signer

An expired link answers 410 {"expired": true}. Only the signer's own email
address receives the new link, so asking for one reveals nothing.
"""

import math
from datetime import timedelta
from io import BytesIO

from flask import Blueprint, jsonify, request, send_file, session
from werkzeug.security import check_password_hash

from database import (
    get_signer,
    get_signer_id_by_link_hash,
    record_failed_link_password,
    refresh_contract_status,
    reset_link_password_attempts,
    transition_signer_status,
    update_signer,
)
from document_store import load_pdf, save_pdf
from mail_i18n import normalize_language, retry_reason_text
from signing_service.signer_links import extend_sign_link, hash_sign_token, link_expired

SUBMISSION_LEASE_SECONDS = 600  # same as signing_service.branches
from signing_service.utils import utc_now, validate_received_pdf

signer_bp = Blueprint("signer", __name__)

MAX_PASSWORD_ATTEMPTS = 5
PASSWORD_LOCK_SECONDS = 15 * 60
SESSION_KEY = "sign_unlocked"

# contract_signers.status -> what the signing page shows.
STAGES = {
    "queued": "waiting_turn",
    "sending_mail": "waiting_turn",
    "awaiting_email": "sign",
    "resending": "processing",
    "submitting_eid": "processing",
    "awaiting_user_confirmation": "review",
    "awaiting_eid_approval": "mitid",
    "completed": "done",
    "signed": "done",
    "declined": "declined",
    "failed": "failed",
}


def _signer_for(token):
    if not token or len(token) > 128:
        return None
    signer_id = get_signer_id_by_link_hash(hash_sign_token(token))
    return get_signer(signer_id) if signer_id else None


def _invalid_link():
    return jsonify({"error": "This signing link is invalid or has expired."}), 404


def _expired_link(signer):
    return jsonify({
        "error": "This signing link has expired.",
        "expired": True,
        # A new link can be mailed while the signer still has to sign.
        "can_renew": _stage(signer) == "sign",
        "sender_name": signer["sender_name"],
        "language": normalize_language(signer.get("language")),
    }), 410


def _password_required(signer):
    return bool(signer.get("signer_password_hash"))


def _is_unlocked(signer):
    if not _password_required(signer):
        return True
    return signer["signer_id"] in session.get(SESSION_KEY, [])


def _locked_response():
    return jsonify({
        "error": "This document is password protected.",
        "password_required": True,
    }), 401


def _stage(signer):
    return STAGES.get(str(signer["status"] or "").lower(), "processing")


@signer_bp.get("/<token>")
def signing_state(token):
    signer = _signer_for(token)
    if not signer:
        return _invalid_link()
    if link_expired(signer):
        return _expired_link(signer)

    if not signer.get("link_opened_at"):
        update_signer(signer["signer_id"], link_opened_at=utc_now())

    unlocked = _is_unlocked(signer)
    stage = _stage(signer)

    state = {
        "stage": stage,
        "language": normalize_language(signer.get("language")),
        "sender_name": signer["sender_name"],
        "password_required": _password_required(signer),
        "unlocked": unlocked,
    }

    # Behind the password, only the sender is shown (the title may itself
    # be confidential).
    if unlocked:
        state.update({
            "title": signer["title"],
            "signer_name": signer["signer_name"],
            "sign_url": signer.get("eid_sign_url") if stage == "mitid" else None,
        })

    return jsonify(state)


def _locked_out(locked_until):
    minutes = max(1, math.ceil((locked_until - utc_now()).total_seconds() / 60))
    # The page translates the message and fills in {minutes}.
    return jsonify({
        "error": "Too many wrong attempts. Try again in {minutes} minutes.",
        "minutes": minutes,
    }), 429


@signer_bp.post("/<token>/unlock")
def unlock(token):
    signer = _signer_for(token)
    if not signer:
        return _invalid_link()
    if link_expired(signer):
        return _expired_link(signer)

    if not _password_required(signer):
        return jsonify({"unlocked": True})

    locked_until = signer.get("link_locked_until")
    if locked_until and locked_until > utc_now():
        return _locked_out(locked_until)

    password = str((request.get_json(silent=True) or {}).get("password") or "")

    if not check_password_hash(signer["signer_password_hash"], password):
        if record_failed_link_password(
            signer["signer_id"], MAX_PASSWORD_ATTEMPTS, PASSWORD_LOCK_SECONDS
        ):
            # This attempt was the last one allowed.
            return _locked_out(utc_now() + timedelta(seconds=PASSWORD_LOCK_SECONDS))
        return jsonify({"error": "Wrong password."}), 401

    reset_link_password_attempts(signer["signer_id"])
    unlocked = set(session.get(SESSION_KEY, []))
    unlocked.add(signer["signer_id"])
    session[SESSION_KEY] = sorted(unlocked)
    session.permanent = True
    return jsonify({"unlocked": True})


@signer_bp.get("/<token>/pdf")
def signing_pdf(token):
    signer = _signer_for(token)
    if not signer:
        return _invalid_link()
    if link_expired(signer):
        return _expired_link(signer)
    if not _is_unlocked(signer):
        return _locked_response()
    if _stage(signer) != "sign":
        return jsonify({"error": "This document can no longer be opened here."}), 409

    try:
        pdf = load_pdf(signer.get("sent_pdf_path") or signer["pdf_path"])
    except FileNotFoundError:
        return jsonify({"error": "This document is no longer available."}), 410

    response = send_file(
        BytesIO(pdf),
        mimetype="application/pdf",
        download_name="document.pdf",
        max_age=0,
    )
    response.headers["Cache-Control"] = "no-store"
    return response


@signer_bp.post("/<token>/submit")
def submit(token):
    from signing_service.branches import process_signer_submission

    signer = _signer_for(token)
    if not signer:
        return _invalid_link()
    if link_expired(signer):
        return _expired_link(signer)
    if not _is_unlocked(signer):
        return _locked_response()
    if _stage(signer) != "sign":
        return jsonify({"error": "This document has already been submitted."}), 409

    upload = request.files.get("pdf")
    pdf_bytes = upload.read() if upload else b""

    if not pdf_bytes.startswith(b"%PDF-"):
        return jsonify({"error": "Please choose a PDF file."}), 400

    language = normalize_language(signer.get("language"))
    sent_ref = signer.get("sent_pdf_path") or signer["pdf_path"]

    if signer.get("sanity_check"):
        try:
            ok, reason = validate_received_pdf(sent_ref, pdf_bytes)
        except Exception as exc:
            print(f"Sanity check crashed for signer {signer['signer_id']}: {exc}", flush=True)
            ok, reason = False, "unreadable"
        if not ok:
            return jsonify({
                "error": retry_reason_text(language, reason),
                "reason": reason,
            }), 422

    # Only one submission can win (double click, two tabs).
    # Lease: the beat only retries this submission if it never finishes.
    if not transition_signer_status(
        signer["signer_id"], ["awaiting_email"], "submitting_eid",
        lease_seconds=SUBMISSION_LEASE_SECONDS,
    ):
        return jsonify({"error": "This document has already been submitted."}), 409

    try:
        received_ref = save_pdf(
            pdf_bytes, "received",
            contract_id=signer["contract_id"], signer_id=signer["signer_id"],
        )
        update_signer(
            signer["signer_id"],
            received_pdf_path=received_ref,
            email_received_at=utc_now(),
            # New stage (MitID): its own reminders.
            reminder_count=0,
            last_reminder_at=None,
            eid_sign_url=None,
        )
        refresh_contract_status(signer["contract_id"])
        # Keep the link (status page, MitID button) alive while processing.
        extend_sign_link(signer["signer_id"])
        process_signer_submission.delay(signer["signer_id"])
    except Exception as exc:
        print(f"Submit failed for signer {signer['signer_id']}: {exc}", flush=True)
        transition_signer_status(signer["signer_id"], ["submitting_eid"], "awaiting_email")
        return jsonify({"error": "Could not submit the document. Please try again."}), 500

    return jsonify({"stage": "processing"}), 202


@signer_bp.post("/<token>/renew")
def renew_link(token):
    """Expired link: mail a new one (rate-limited by resend_response)."""
    from routes.dashboard_routes import resend_response

    signer = _signer_for(token)
    if not signer:
        return _invalid_link()
    if not link_expired(signer):
        return jsonify({"error": "This link is still valid. Reload the page."}), 409
    if _stage(signer) != "sign":
        return jsonify({"error": "A new link cannot be sent for this document. Contact the sender."}), 409

    response = resend_response(signer["contract_id"], signer["signer_id"], "mail")
    status = response[1] if isinstance(response, tuple) else response.status_code
    if status >= 400:
        return response
    return jsonify({"message": "A new link has been sent to your email."}), 202
