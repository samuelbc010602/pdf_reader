"""
Saved templates (template_store.py), for logged-in users only.

  GET    /api/templates               list (no PDFs)
  POST   /api/templates               multipart: pdf, name, description
  GET    /api/templates/<id>/pdf      the PDF, to open as a new document
  PATCH  /api/templates/<id>          {"name", "description"}
  DELETE /api/templates/<id>

Every query filters on the current user, so another user's template answers
404 (never 403: no hint that the id exists).
"""

import io
import json
import re
from io import BytesIO

from flask import Blueprint, jsonify, request, send_file
from flask_login import current_user, login_required
from pypdf import PdfReader

from rate_limit import allow, too_many
from template_store import (
    KEEP,
    MAX_DESCRIPTION_LENGTH,
    MAX_NAME_LENGTH,
    MAX_TEMPLATES_PER_USER,
    count_templates,
    create_template,
    delete_template,
    find_template_by_content,
    list_templates,
    load_template_pdf,
    update_template,
)

template_bp = Blueprint("templates", __name__)


def _json_row(row):
    return {
        "id": row["template_id"],
        "name": row["name"],
        "description": row["description"],
        "file_name": row["file_name"],
        "size_bytes": row["size_bytes"],
        "page_count": row["page_count"],
        "settings": row.get("settings"),
        "created_at": row["created_at"].isoformat(),
        "updated_at": row["updated_at"].isoformat(),
    }


def _clean_text(value, max_length):
    """Stripped single-line-ish text, or None if not a string / too long."""
    if not isinstance(value, str):
        return None
    value = value.strip()
    return value if len(value) <= max_length else None


MAX_ROLES = 20
MAX_ROLE_LENGTH = 60
MAX_LLM_PROMPT = 10000
SIGN_METHODS = ("eid", "mail")
_BOOLEAN_SETTINGS = (
    "ordering_matters", "sign_same_pdf", "wait_for_pdf_approval",
    "sanity_check", "llm_check", "reminders_enabled", "notify_sender",
)


def _clean_settings(raw):
    """
    The signing setup a template may store, or raises ValueError. Only these
    keys are kept; names, emails and the signer password are never stored
    (they differ per case, and a password must not sit in a template).
    """
    if raw is None:
        return None
    if not isinstance(raw, dict):
        raise ValueError("Invalid template settings.")

    settings = {}
    for key in _BOOLEAN_SETTINGS:
        if key in raw:
            if not isinstance(raw[key], bool):
                raise ValueError("Invalid template settings.")
            settings[key] = raw[key]

    if "sign_method" in raw:
        if raw["sign_method"] not in SIGN_METHODS:
            raise ValueError("Invalid template settings.")
        settings["sign_method"] = raw["sign_method"]

    if "reminder_interval_days" in raw:
        days = raw["reminder_interval_days"]
        if not isinstance(days, int) or isinstance(days, bool) or not 1 <= days <= 14:
            raise ValueError("Invalid template settings.")
        settings["reminder_interval_days"] = days

    if "llm_signing_prompt" in raw:
        prompt = raw["llm_signing_prompt"]
        if not isinstance(prompt, str) or len(prompt) > MAX_LLM_PROMPT:
            raise ValueError("Invalid template settings.")
        settings["llm_signing_prompt"] = prompt.strip()

    roles = raw.get("roles", [])
    if not isinstance(roles, list) or not 1 <= len(roles) <= MAX_ROLES:
        raise ValueError("A signing setup needs between 1 and 20 signer roles.")
    cleaned_roles = []
    for role in roles:
        label = role.get("label") if isinstance(role, dict) else None
        if not isinstance(label, str) or len(label.strip()) > MAX_ROLE_LENGTH:
            raise ValueError("A signer role can be at most 60 characters.")
        cleaned_roles.append({"label": label.strip()})
    settings["roles"] = cleaned_roles
    return settings


def _pdf_pages(pdf_bytes):
    """(page_count, None) for a usable PDF, else (None, reason)."""
    if not pdf_bytes.startswith(b"%PDF-"):
        return None, "The uploaded file is not a valid PDF."
    try:
        reader = PdfReader(io.BytesIO(pdf_bytes))
        if reader.is_encrypted and not reader.decrypt(""):
            return None, "The PDF is password protected. Please upload it without a password."
        pages = len(reader.pages)
    except Exception:
        return None, "The PDF could not be read. It may be damaged."
    if pages == 0:
        return None, "The PDF has no pages."
    return pages, None


def _safe_file_name(name):
    base = re.sub(r"[^\w\-. ]+", "", name, flags=re.UNICODE).strip() or "template"
    return base[:100] + ("" if base.lower().endswith(".pdf") else ".pdf")


@template_bp.get("")
@login_required
def templates_list():
    return jsonify({
        "templates": [_json_row(row) for row in list_templates(current_user.user_id)],
        "limit": MAX_TEMPLATES_PER_USER,
    })


@template_bp.post("")
@login_required
def templates_create():
    if not allow("template-create", current_user.user_id, limit=30, window=3600):
        return too_many("You have saved many templates in a short time. Please wait a while.")

    name = _clean_text(request.form.get("name", ""), MAX_NAME_LENGTH)
    if not name:
        return jsonify({"error": "Give the template a name (at most 120 characters)."}), 400
    description = _clean_text(request.form.get("description", ""), MAX_DESCRIPTION_LENGTH)
    if description is None:
        return jsonify({"error": "The description can be at most 500 characters."}), 400

    settings = None
    if request.form.get("settings"):
        try:
            settings = _clean_settings(json.loads(request.form["settings"]))
        except (ValueError, json.JSONDecodeError) as exc:
            message = str(exc) if isinstance(exc, ValueError) and not isinstance(exc, json.JSONDecodeError) else "Invalid template settings."
            return jsonify({"error": message}), 400

    upload = request.files.get("pdf")
    pdf_bytes = upload.read() if upload else b""
    pages, problem = _pdf_pages(pdf_bytes)
    if problem:
        return jsonify({"error": problem}), 400

    if find_template_by_content(current_user.user_id, pdf_bytes):
        return jsonify({
            "error": "This document is already saved as one of your templates."
        }), 409

    if count_templates(current_user.user_id) >= MAX_TEMPLATES_PER_USER:
        return jsonify({
            "error": "You have reached the maximum of 20 templates. Delete one to save a new one."
        }), 409

    row = create_template(
        current_user.user_id, name, description,
        _safe_file_name(name), pdf_bytes, pages, settings,
    )
    return jsonify({"template": _json_row(row)}), 201


@template_bp.get("/<int:template_id>/pdf")
@login_required
def templates_pdf(template_id):
    found = load_template_pdf(template_id, current_user.user_id)
    if not found:
        return jsonify({"error": "Template not found."}), 404
    pdf_bytes, file_name = found
    response = send_file(
        BytesIO(pdf_bytes),
        mimetype="application/pdf",
        download_name=file_name,
        max_age=0,
    )
    response.headers["Cache-Control"] = "no-store"
    return response


@template_bp.patch("/<int:template_id>")
@login_required
def templates_update(template_id):
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid input"}), 400

    name = description = None
    if "name" in data:
        name = _clean_text(data["name"], MAX_NAME_LENGTH)
        if not name:
            return jsonify({"error": "Give the template a name (at most 120 characters)."}), 400
    if "description" in data:
        description = _clean_text(data["description"], MAX_DESCRIPTION_LENGTH)
        if description is None:
            return jsonify({"error": "The description can be at most 500 characters."}), 400

    settings = KEEP
    if "settings" in data:
        try:
            settings = _clean_settings(data["settings"])
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400

    row = update_template(template_id, current_user.user_id, name, description, settings)
    if not row:
        return jsonify({"error": "Template not found."}), 404
    return jsonify({"template": _json_row(row)})


@template_bp.delete("/<int:template_id>")
@login_required
def templates_delete(template_id):
    if not delete_template(template_id, current_user.user_id):
        return jsonify({"error": "Template not found."}), 404
    return jsonify({"deleted": True})
