import json

from flask import Blueprint, jsonify, request
from celery.result import AsyncResult

import os
import uuid

from flask import request, jsonify, current_app
from werkzeug.utils import secure_filename
from celery_app import celery
from flask_login import current_user
from signing_service.branches import send_contract_task
from mail_i18n import normalize_language

signature_bp = Blueprint("signature", __name__)

@signature_bp.post("/send_contract")
def send_contract():

    pdf = request.files.get("pdf")
    print("this is the requst.form",request.form)
    name = request.form.get("name")
    mail = request.form.get("mail")

    if not pdf:
        return jsonify({
            "status": "error",
            "message": "No PDF file was provided."
        }), 400

    signers_raw = request.form.get("signers")

    if not signers_raw:
        return jsonify({"error": "No signers provided"}), 400

    try:
        signers = json.loads(signers_raw)

        if not isinstance(signers, list) or not signers:
            raise ValueError("Invalid signer list")

        for signer in signers:
            if not signer.get("name") or not signer.get("mail"):
                raise ValueError("Each signer needs a name and email")

    except (json.JSONDecodeError, ValueError, AttributeError) as e:
        return jsonify({"error": str(e)}), 400
    
    llm_check = request.form.get("llm_check", "false").lower() == "true"

    llm_signing_prompt = (
        request.form.get("llm_signing_prompt", "").strip()
        if llm_check
        else None
    )

    if llm_check and not llm_signing_prompt:
        return jsonify({
            "error": "LLM signing instructions are required."
        }), 400
        
    title = request.form.get("title")
    sign_method = request.form.get("sign_method")
    signSamePdf = request.form.get("signSamePdf")
    waitForPdfApproval = request.form.get("waitForPdfApproval")
    sanity_check = request.form.get("sanity_check")

    ordering_matters = (
        request.form.get("ordering_matters", "").lower()
        in ("true", "1", "yes")
    )

    # Automatic reminders to signers + mails to the sender (completed/declined).
    reminders_enabled = request.form.get("reminders_enabled", "true").lower() == "true"
    try:
        reminder_interval_days = min(max(int(request.form.get("reminder_interval_days", 3)), 1), 14)
    except (TypeError, ValueError):
        reminder_interval_days = 3
    notify_sender = request.form.get("notify_sender", "true").lower() == "true"

    # Where the app runs (links in mails to the sender).
    app_base_url = (
        current_app.config.get("FRONTEND_BASE_URL")
        or request.headers.get("Origin")
        or request.host_url
    ).rstrip("/")

    # Senders without an account get a link to a single-contract dashboard.
    guest_access = request.form.get("guest_access", "").lower() == "true"
    guest_access_email = None

    if guest_access:
        guest_access_email = (request.form.get("sender_email") or mail or "").strip()

        if not guest_access_email:
            return jsonify({
                "error": "An email address is required to receive the contract link."
            }), 400

    # Mails for this contract use the sender's site language: the saved
    # profile language when logged in, otherwise what the page showed.
    if current_user.is_authenticated:
        language = normalize_language(getattr(current_user, "language", None))
        user_id = current_user.user_id
    else:
        language = normalize_language(request.form.get("language"))
        user_id = None

    # Save PDF to persistent storage
    upload_dir = current_app.config.get(
        "SIGNING_UPLOAD_DIR",
        os.path.join(current_app.instance_path, "signing_uploads")
    )

    os.makedirs(upload_dir, exist_ok=True)

    pdf_path = os.path.join(
        upload_dir,
        f"{uuid.uuid4()}.pdf"
    )

    pdf.save(pdf_path)

    # Submit background task
    task = send_contract_task.delay(
        pdf_path,
        title,
        name,
        mail,
        sign_method,
        signers,
        ordering_matters,
        signSamePdf,
        waitForPdfApproval,
        llm_signing_prompt,
        llm_check,
        sanity_check,
        guest_access_email=guest_access_email,
        app_base_url=app_base_url,
        language=language,
        user_id=user_id,
        reminders_enabled=reminders_enabled,
        reminder_interval_days=reminder_interval_days,
        notify_sender=notify_sender,
    )

    return jsonify({
        "status": "accepted",
        "message": "Signing process started.",
        "task_id": task.id
    }), 202

@signature_bp.get("/signing_status/<task_id>")
def signing_status(task_id):

    task = AsyncResult(task_id, app=celery)

    result = task.result if task.ready() else None

    return jsonify({
        "task_id": task_id,
        "celery_status": task.state,
        "result": result
    }), 200