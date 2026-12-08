# routes/dashboard.py

from rate_limit import allow
from flask import Blueprint, jsonify, request, send_file
from flask_login import login_required, current_user
from psycopg2.extras import RealDictCursor
from psycopg2 import errors as pg_errors
from contextlib import closing
from io import BytesIO

import json
import requests

from datetime import timedelta

from config import (
    SIGNITS_API_KEY,
    SIGNITS_BASE_URL,
    MAX_AUTO_REMINDERS,
    REMINDER_DAY_SECONDS,
)
from database import *
from signing_service.utils import RESEND_MAIL_FROM, RESEND_EID_FROM
from signing_service.signature_proof import (
    split_signed_pdf_bytes,
    build_contract_proof,
    merge_pdfs,
    proof_texts,
)


dashboard_bp = Blueprint("dashboard", __name__)


# --------------------------------------------------
# Helpers
# --------------------------------------------------

def parse_signits_ids(past_contracts, current_signits_id):
    """
    Combine past_contracts and the current Signits contract ID.

    Supports:
        [212, 213]
        "{212,213}"
        "[212, 213]"
        "212,213"

    Removes duplicates while preserving order.
    """

    values = []

    if isinstance(past_contracts, list):
        values = past_contracts

    elif isinstance(past_contracts, str) and past_contracts.strip():

        raw = past_contracts.strip()

        if raw.startswith("{") and raw.endswith("}"):
            contents = raw[1:-1].strip()
            values = contents.split(",") if contents else []

        elif raw.startswith("[") and raw.endswith("]"):
            try:
                parsed = json.loads(raw)
                values = parsed if isinstance(parsed, list) else [parsed]
            except (ValueError, TypeError):
                values = []

        else:
            values = raw.split(",")

    elif past_contracts is not None:
        values = [past_contracts]

    signits_ids = []
    seen = set()

    for value in values:
        if value is None or str(value).strip() == "":
            continue

        try:
            signits_id = int(value)
        except (ValueError, TypeError):
            continue

        if signits_id not in seen:
            signits_ids.append(signits_id)
            seen.add(signits_id)

    if current_signits_id is not None:
        try:
            signits_id = int(current_signits_id)

            if signits_id not in seen:
                signits_ids.append(signits_id)
                seen.add(signits_id)

        except (ValueError, TypeError):
            pass

    return signits_ids


def fetch_signits_pdf(signits_contract_id):
    """
    Fetch a PDF from Signits and return its bytes.
    Does not save the PDF locally.
    """

    if not SIGNITS_API_KEY:
        raise RuntimeError("SIGNITS_API_KEY is not configured.")

    if not signits_contract_id:
        raise ValueError("Missing Signits contract ID.")

    target_url = (
        f"{SIGNITS_BASE_URL}/api/v1/contracts/"
        f"{signits_contract_id}/pdf"
    )

    headers = {
        "Authorization": f"Bearer {SIGNITS_API_KEY}"
    }

    response = requests.get(
        target_url,
        headers=headers,
        timeout=60
    )

    response.raise_for_status()

    pdf_data = response.content

    if not pdf_data.startswith(b"%PDF-"):
        raise ValueError("Signits did not return a valid PDF.")

    return pdf_data


def pdf_response(pdf_data, filename):
    """
    Return PDF bytes as an inline PDF response.
    """

    return send_file(
        BytesIO(pdf_data),
        mimetype="application/pdf",
        as_attachment=False,
        download_name=filename
    )


# --------------------------------------------------
# Shared contract operations
# Used by the logged-in dashboard (below) and by guest access links
# (routes/contract_access_routes.py). Callers check access first.
# --------------------------------------------------

def owns_contract(contract_id, user_id):
    row = execute_query(
        "SELECT 1 FROM contracts WHERE contract_id = %s AND user_id = %s",
        (contract_id, user_id),
        fetchone=True,
    )
    return row is not None


def _iso(value):
    return value.isoformat() if value else None


def next_reminder_at(enabled, interval_days, status, count, last_reminder, mail_sent, eid_sent):
    """When the next automatic reminder is due (None if none will be sent)."""
    status = str(status or "").lower()
    if not enabled or (count or 0) >= MAX_AUTO_REMINDERS:
        return None
    if status not in ("awaiting_email", "awaiting_eid_approval"):
        return None

    stage_start = mail_sent if status == "awaiting_email" else eid_sent
    anchors = [value for value in (last_reminder, stage_start) if value]
    if not anchors:
        return None

    return max(anchors) + timedelta(seconds=(interval_days or 3) * REMINDER_DAY_SECONDS)


def resend_options(status, received_pdf_path):
    """
    Which resends the dashboard may offer for a signer:
    - mail: the signer has not returned a signed PDF (or declined MitID and
      should start over).
    - eid: the signer returned a signed PDF by mail but has not completed
      MitID (still pending, declined, or the Signits step failed).
    """
    status = str(status or "").lower()
    has_reply = bool(received_pdf_path)

    can_mail = status in RESEND_MAIL_FROM
    can_eid = status in RESEND_EID_FROM and (
        status == "awaiting_eid_approval" or has_reply
    )

    return {"can_resend_mail": can_mail, "can_resend_eid": can_eid}


def display_signer_status(per_signer, signer_status, contract_status, signed_at):
    """
    The status shown for a signer. Per-signer contracts (waitForPdfApproval)
    track each signer themselves. Direct contracts are one Signits contract
    for everyone: the signer rows stay 'queued', so derive the status from
    the signer's own signed_at (recorded by check_contract) and the
    contract's status.
    """
    if per_signer:
        return signer_status

    contract_status = str(contract_status or "").lower()
    if signed_at or contract_status in ("completed", "signed"):
        return "completed"
    if contract_status in ("declined", "cancelled", "failed"):
        return contract_status
    return "awaiting_eid_approval"


def contracts_payload(where_sql, params):
    """
    Build the dashboard JSON ({contracts, stats}) for the contracts
    matching `where_sql` (a condition on alias c).
    """
    with closing(get_connection()) as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                f"""
                SELECT
                    c.contract_id,
                    c.title,
                    c.status AS contract_status,
                    c.created_at,
                    c.sign_method,
                    c.past_contracts,
                    c.signits_contract_id,
                    c.signsamepdf,
                    c.waitforpdfapproval,
                    c.wait_confirmation,
                    c.ordering_matters,
                    c.llm_check,
                    c.sanity_check,
                    c.language,
                    c.reminders_enabled,
                    c.reminder_interval_days,
                    c.notify_sender,
                    c.folder_id,
                    (c.signer_password_hash IS NOT NULL) AS password_protected,

                    s.signer_id,
                    s.position,
                    s.signer_name,
                    s.signer_mail,
                    s.signer_role,
                    s.status AS signer_status,
                    s.llm_status,
                    s.signits_signed,
                    s.pdf_signed,
                    s.signed_pdf_path,
                    s.received_pdf_path,
                    s.signits_contract_id AS signer_signits_id,
                    s.retries,
                    s.mail_sent_at,
                    s.email_received_at,
                    s.eid_sent_at,
                    s.signed_at,
                    s.declined_at,
                    s.mail_sent_count,
                    s.eid_sent_count,
                    s.reminder_count,
                    s.last_reminder_at

                FROM contracts c
                LEFT JOIN contract_signers s
                    ON s.contract_id = c.contract_id

                WHERE {where_sql}

                ORDER BY
                    c.created_at DESC,
                    c.contract_id DESC,
                    s.position ASC
                """,
                params,
            )

            rows = cursor.fetchall()

    contracts = {}

    for row in rows:
        (
            contract_id,
            title,
            contract_status,
            created_at,
            sign_method,
            past_contracts,
            signits_contract_id,
            sign_same_pdf,
            wait_for_pdf_approval,
            wait_confirmation,
            ordering_matters,
            llm_check,
            sanity_check,
            contract_language,
            reminders_enabled,
            reminder_interval_days,
            notify_sender,
            folder_id,
            password_protected,
            signer_id,
            position,
            signer_name,
            signer_mail,
            signer_role,
            signer_status,
            llm_status,
            signits_signed,
            pdf_signed,
            signed_pdf_path,
            received_pdf_path,
            signer_signits_id,
            retries,
            mail_sent_at,
            email_received_at,
            eid_sent_at,
            signed_at,
            declined_at,
            mail_sent_count,
            eid_sent_count,
            reminder_count,
            last_reminder_at,
        ) = row

        if contract_id not in contracts:
            contracts[contract_id] = {
                "contract_id": contract_id,
                "title": title,
                "status": contract_status,
                "created_at": (
                    created_at.isoformat() if created_at else None
                ),
                "sign_method": sign_method,
                "past_contracts": past_contracts,
                "signits_contract_id": signits_contract_id,

                "signSamePdf": sign_same_pdf,
                "waitForPdfApproval": wait_for_pdf_approval,
                "waitForConfirmation": wait_confirmation,
                "orderingMatters": ordering_matters,
                "llmCheck": llm_check,
                "sanityCheck": sanity_check,
                "language": contract_language,
                "remindersEnabled": reminders_enabled,
                "reminderIntervalDays": reminder_interval_days,
                "notifySender": notify_sender,
                "passwordProtected": bool(password_protected),
                "folder_id": folder_id,

                # False for direct contracts (one Signits contract for all
                # signers): only signed / not signed is known per signer.
                "tracksSigners": bool(wait_for_pdf_approval or wait_confirmation),

                "signers": [],
            }

        # LEFT JOIN can produce a row without a signer.
        if signer_id is None:
            continue

        per_signer = contracts[contract_id]["tracksSigners"]
        shown_status = display_signer_status(
            per_signer, signer_status, contract_status, signed_at
        )

        contracts[contract_id]["signers"].append({
            "signer_id": signer_id,
            "position": position,
            "name": signer_name,
            "mail": signer_mail,
            "role": signer_role,
            "status": shown_status,

            # This is the explanation generated by the LLM
            # when it decides to halt the signing workflow.
            "llm_status": llm_status,

            "signits_signed": signits_signed,
            "pdf_signed": pdf_signed,
            "signed_pdf_path": signed_pdf_path,

            # Signing history
            "mail_sent_at": _iso(mail_sent_at),
            "email_received_at": _iso(email_received_at),
            "eid_sent_at": _iso(eid_sent_at),
            "signed_at": _iso(signed_at),
            "declined_at": _iso(declined_at),
            "mail_sent_count": mail_sent_count or 0,
            "eid_sent_count": eid_sent_count or 0,
            # Rejected replies (failed sanity check / ignored after a resend).
            "rejected_replies": retries or 0,
            "has_signits_contract": bool(
                signer_signits_id and str(signer_signits_id) != "NO_ID"
            ),
            **(
                resend_options(signer_status, received_pdf_path)
                if per_signer
                else {"can_resend_mail": False, "can_resend_eid": False}
            ),

            # Automatic reminders for the current stage.
            "reminder_count": reminder_count or 0,
            "max_reminders": MAX_AUTO_REMINDERS,
            "last_reminder_at": _iso(last_reminder_at),
            "next_reminder_at": _iso(next_reminder_at(
                reminders_enabled, reminder_interval_days, signer_status,
                reminder_count, last_reminder_at, mail_sent_at, eid_sent_at,
            )),
        })

    contract_list = list(contracts.values())

    return {
        "contracts": contract_list,
        "stats": {
            "total": len(contract_list),
            "pending": sum(
                1 for contract in contract_list
                if str(contract["status"]).lower()
                not in ("completed", "signed", "failed", "declined")
            ),
            "completed": sum(
                1 for contract in contract_list
                if str(contract["status"]).lower() in ("completed", "signed")
            ),
        },
    }


def signer_signits_id(contract_id, signer_id):
    """
    The Signits contract ID holding this signer's signed version.

    Prefer contract_signers.signits_contract_id. If that is NULL, fall back
    to the historical mapping:
        past_contracts[0] -> signer with lowest position
        past_contracts[1] -> signer with second-lowest position
        ...
        signits_contract_id -> latest signer/version

    Raises LookupError with a user-facing message when not found.
    """
    with closing(get_connection()) as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cursor:
            cursor.execute("""
                SELECT past_contracts, signits_contract_id
                FROM contracts
                WHERE contract_id = %s
            """, (contract_id,))
            contract = cursor.fetchone()

            if not contract:
                raise LookupError("Contract not found.")

            cursor.execute("""
                SELECT signer_id, position, signits_contract_id
                FROM contract_signers
                WHERE contract_id = %s
                ORDER BY position ASC
            """, (contract_id,))
            signers = cursor.fetchall()

    index = next(
        (i for i, s in enumerate(signers) if str(s["signer_id"]) == str(signer_id)),
        None,
    )
    if index is None:
        raise LookupError("Signer not found for this contract.")

    direct = signers[index]["signits_contract_id"]
    try:
        if direct is not None and str(direct) != "NO_ID":
            return int(direct)
    except (ValueError, TypeError):
        pass

    signits_ids = parse_signits_ids(
        contract["past_contracts"],
        contract["signits_contract_id"],
    )
    if index >= len(signits_ids):
        raise LookupError("No Signits contract ID was found for this signer.")

    return signits_ids[index]


def signer_pdf_response(contract_id, signer_id, variant="document"):
    """
    The exact PDF this signer signed, as returned by Signits.
    variant: "document" (without the proof page), "proof" (only this
    signer's signature proof) or "full" (both, as Signits returns it).
    """
    if variant not in PDF_VARIANTS:
        return jsonify({"error": f"Unknown variant. Use one of: {', '.join(PDF_VARIANTS)}."}), 400

    try:
        signits_id = signer_signits_id(contract_id, signer_id)
        print(f"Fetching signer PDF: contract={contract_id}, signer={signer_id}, signits_id={signits_id}, variant={variant}", flush=True)
        pdf_data = fetch_signits_pdf(signits_id)
        base = f"contract_{contract_id}_signer_{signer_id}"

        row = execute_query("""
            SELECT c.title, c.language, s.position, s.signer_name, s.signer_mail
            FROM contract_signers s
            JOIN contracts c ON c.contract_id = s.contract_id
            WHERE s.contract_id = %s AND s.signer_id = %s
        """, (contract_id, signer_id), fetchone=True)
        title, language, position, name, mail = row or (None, "da", None, None, None)
        texts = proof_texts(language)

        document, signits_proof = split_signed_pdf_bytes(pdf_data)
        proof = None
        if signits_proof is not None:
            proof = build_contract_proof(
                [{"position": position, "name": name, "email": mail, "proof": signits_proof}],
                title or "",
                language,
            ) if language != "da" else signits_proof

        if variant == "full":
            # Danish: exactly what Signits returned.
            full = pdf_data if proof is signits_proof else merge_pdfs([document, proof])
            return pdf_response(full, f"{base}_{texts['file_with_proof']}.pdf")

        if variant == "proof":
            if proof is None:
                raise LookupError("No signature proof is available for this signer.")
            return pdf_response(proof, f"{base}_{texts['file_proof']}.pdf")

        return pdf_response(document, f"{base}.pdf")

    except LookupError as e:
        return jsonify({"error": str(e)}), 404

    except requests.exceptions.RequestException as e:
        print(f"Signits signer PDF request failed: contract={contract_id}, signer={signer_id}: {e}", flush=True)
        return jsonify({"error": "Could not fetch the signer PDF from Signits."}), 502

    except Exception as e:
        print(f"Error retrieving signer PDF: contract={contract_id}, signer={signer_id}: {e}", flush=True)
        return jsonify({"error": "Could not retrieve the signer PDF."}), 500


# --------------------------------------------------
# Final contract PDF: document / signature proofs / both
# --------------------------------------------------

PDF_VARIANTS = ("full", "document", "proof")
SIGNED_STATUSES = ("completed", "signed")


def build_contract_pdf(contract_id, variant="full"):
    """
    Returns (pdf_bytes, filename).

    - waitForPdfApproval = FALSE: one Signits contract for all signers; its
      PDF is split into the document and Signits' own proof page(s).
    - waitForPdfApproval = TRUE: one Signits contract per signer. Every
      signer's PDF is split; the document is the last signer's version
      (signSamePdf) or all signers' versions in order, and the proof is a
      combined certificate of all signers who have signed so far.

    Raises LookupError when there is nothing signed yet.
    """
    contract = execute_query("""
        SELECT title, waitforpdfapproval, signsamepdf, signits_contract_id, language
        FROM contracts
        WHERE contract_id = %s
    """, (contract_id,), fetchone=True)

    if not contract:
        raise LookupError("Contract not found.")

    title, wait_for_pdf_approval, sign_same_pdf, contract_signits_id, language = contract
    texts = proof_texts(language)

    signers = execute_query("""
        SELECT signer_id, position, signer_name, signer_mail, status
        FROM contract_signers
        WHERE contract_id = %s
        ORDER BY position ASC
    """, (contract_id,), fetchall=True)
    safe_title = "".join(c if c.isalnum() or c in "-_ " else "_" for c in (title or "contract")).strip() or "contract"

    if not wait_for_pdf_approval:
        if contract_signits_id is None:
            raise LookupError("No Signits contract is associated with this contract.")

        document, proof = split_signed_pdf_bytes(fetch_signits_pdf(contract_signits_id))
        combined_proof = build_contract_proof(
            [], title, language, single_proof=proof, signer_count=len(signers),
        )

    else:
        documents, entries = [], []

        for signer_id, position, name, mail, status in signers:
            if str(status).lower() not in SIGNED_STATUSES:
                continue

            signed = fetch_signits_pdf(signer_signits_id(contract_id, signer_id))
            signer_document, signer_proof = split_signed_pdf_bytes(signed)
            documents.append(signer_document)

            if signer_proof:
                entries.append({
                    "position": position, "name": name, "email": mail,
                    "proof": signer_proof,
                })

        if not documents:
            raise LookupError("No signer has signed this contract yet.")

        document = documents[-1] if sign_same_pdf else merge_pdfs(documents)
        combined_proof = build_contract_proof(entries, title, language)

    if variant == "document":
        return document, f"{safe_title}.pdf"

    if variant == "proof":
        if not combined_proof:
            raise LookupError("No signature proof is available for this contract.")
        return combined_proof, f"{safe_title}_{texts['file_proof']}.pdf"

    return merge_pdfs([document, combined_proof]), f"{safe_title}_{texts['file_with_proof']}.pdf"


def contract_pdf_response(contract_id, variant="full"):
    if variant not in PDF_VARIANTS:
        return jsonify({"error": f"Unknown variant. Use one of: {', '.join(PDF_VARIANTS)}."}), 400

    try:
        pdf_data, filename = build_contract_pdf(contract_id, variant)
        return pdf_response(pdf_data, filename)

    except LookupError as e:
        return jsonify({"error": str(e)}), 404

    except requests.exceptions.RequestException as e:
        print(f"Signits PDF request failed for contract {contract_id}: {e}", flush=True)
        return jsonify({"error": "Could not fetch the PDF from Signits."}), 502

    except Exception as e:
        print(f"Error building contract PDF {contract_id} ({variant}): {e}", flush=True)
        return jsonify({"error": "Could not retrieve the contract PDF."}), 500


def llm_status_response(contract_id):
    try:
        rows = execute_query("""
            SELECT signer_id, llm_status
            FROM contract_signers
            WHERE contract_id = %s
            ORDER BY position ASC
        """, (contract_id,), fetchall=True)

        return jsonify({"res": {signer_id: llm_status for signer_id, llm_status in rows}})

    except Exception as e:
        print(f"Failed to get llm status for contract {contract_id}: {e}", flush=True)
        return jsonify({
            "error": f"Failed to get llm status for contract_id {contract_id}"
        }), 500


def proceed_response(contract_id, signer_id):
    """Proceed with signing after user information review."""
    try:
        signer = execute_query("""
            SELECT status
            FROM contract_signers
            WHERE contract_id = %s
              AND signer_id = %s
        """, (contract_id, signer_id), fetchone=True)

        if not signer:
            return jsonify({"error": "Signer not found."}), 404

        if signer[0] != "awaiting_user_information":
            return jsonify({
                "error": "This signer is not awaiting user information confirmation."
            }), 409

        try:
            set_wait_confirmation(contract_id, True)
        except Exception:
            return jsonify({
                "error": f"could not confirmation for contact_id {contract_id} for signer {signer_id}"
            }), 500

        return jsonify({"success": True}), 200

    except Exception as e:
        print(f"Could not proceed with signing: contract={contract_id}, signer={signer_id}: {e}", flush=True)
        return jsonify({"error": "Could not proceed with signing."}), 500


def confirm_response(contract_id):
    """Approve continuing after the LLM halted the signing process."""
    try:
        row = execute_query("""
            UPDATE contracts
            SET wait_confirmation = FALSE,
                updated_at = NOW()
            WHERE contract_id = %s
            RETURNING wait_confirmation
        """, (contract_id,), fetchone=True)

        if not row:
            return jsonify({"error": "Contract not found."}), 404

        return jsonify({
            "success": True,
            "waitForConfirmation": row[0],
            "message": "Signing confirmation accepted.",
        }), 200

    except Exception as e:
        print("Contract confirmation error:", e)
        return jsonify({"error": "Could not confirm contract signing."}), 500


RESEND_KINDS = ("mail", "eid")


def resend_response(contract_id, signer_id, kind):
    """
    Re-send a signing step to a signer who declined or has not answered.

    kind="mail": mail the PDF again (signer has not returned a signed PDF,
                 or should start over after declining).
    kind="eid":  signer returned the signed PDF by mail but has not completed
                 MitID: re-send the MitID link, or after a decline create a
                 new Signits contract from the PDF they returned.

    The actual sending runs in Celery (signing.resend_signer).
    """
    from signing_service.branches import resend_signer_task

    if kind not in RESEND_KINDS:
        return jsonify({"error": "Unknown resend type. Use 'mail' or 'eid'."}), 400

    try:
        signer = get_signer(signer_id)

        if not signer or int(signer["contract_id"]) != int(contract_id):
            return jsonify({"error": "Signer not found."}), 404

        status = str(signer["status"] or "").lower()
        options = resend_options(status, signer.get("received_pdf_path"))

        if kind == "mail" and not options["can_resend_mail"]:
            return jsonify({"error": "The signing email cannot be re-sent for this signer right now."}), 409

        if kind == "eid" and not options["can_resend_eid"]:
            return jsonify({
                "error": "MitID can only be re-sent after the signer has returned the signed PDF by email."
            }), 409

        # Each resend mails the signer: at most 3 per signer per hour.
        if not allow("resend-signer", signer_id, limit=3, window=3600):
            return jsonify({
                "error": "This signer was already reminded several times in the last hour. Please wait before sending again."
            }), 429

        # Claim the signer so the beat worker / a double click cannot interfere.
        if not transition_signer_status(signer_id, [status], "resending"):
            return jsonify({"error": "This signer was updated in the meantime. Refresh and try again."}), 409

        refresh_contract_status(contract_id)
        try:
            resend_signer_task.delay(signer_id, kind, status)
        except Exception:
            # Queue unreachable: put the signer back so they are not stuck
            # in "resending" forever.
            transition_signer_status(signer_id, ["resending"], status)
            refresh_contract_status(contract_id)
            raise

        return jsonify({"success": True, "kind": kind, "status": "resending"}), 202

    except Exception as e:
        print(f"Resend failed: contract={contract_id}, signer={signer_id}, kind={kind}: {e}", flush=True)
        return jsonify({"error": "Could not resend. Please try again."}), 502


# --------------------------------------------------
# Logged-in dashboard routes (/api/dashboard/...)
# --------------------------------------------------

def _not_found():
    return jsonify({"error": "Contract not found."}), 404


@dashboard_bp.get("/contracts")
@login_required
def get_dashboard_contracts():
    try:
        return jsonify(contracts_payload("c.user_id = %s", (current_user.id,))), 200
    except Exception as e:
        print("Dashboard contracts error:", e)
        return jsonify({"error": "Could not retrieve dashboard contracts."}), 500


@dashboard_bp.get("/recent-signers")
@login_required
def recent_signers():
    """People the user has sent contracts to (suggestions when adding signers)."""
    try:
        return jsonify({"signers": get_recent_signers(current_user.user_id)}), 200
    except Exception as e:
        print("Recent signers error:", e)
        return jsonify({"signers": []}), 200


@dashboard_bp.get("/contracts/<int:contract_id>/pdf")
@login_required
def get_contract_pdf(contract_id):
    if not owns_contract(contract_id, current_user.id):
        return _not_found()
    return contract_pdf_response(contract_id, request.args.get("variant", "full"))


@dashboard_bp.get("/contracts/<int:contract_id>/llm")
@login_required
def get_llm_status(contract_id):
    if not owns_contract(contract_id, current_user.id):
        return _not_found()
    return llm_status_response(contract_id)


@dashboard_bp.get("/contracts/<int:contract_id>/signers/<int:signer_id>/pdf")
@login_required
def get_signer_pdf(contract_id, signer_id):
    if not owns_contract(contract_id, current_user.id):
        return _not_found()
    return signer_pdf_response(contract_id, signer_id, request.args.get("variant", "document"))


@dashboard_bp.post("/contracts/<int:contract_id>/signers/<int:signer_id>/proceed")
@login_required
def proceed_with_signing(contract_id, signer_id):
    if not owns_contract(contract_id, current_user.id):
        return _not_found()
    return proceed_response(contract_id, signer_id)


@dashboard_bp.post("/contracts/<int:contract_id>/confirm")
@login_required
def confirm_contract_signing(contract_id):
    if not owns_contract(contract_id, current_user.id):
        return _not_found()
    return confirm_response(contract_id)


@dashboard_bp.post("/contracts/<int:contract_id>/signers/<int:signer_id>/resend")
@login_required
def resend_signer(contract_id, signer_id):
    if not owns_contract(contract_id, current_user.id):
        return _not_found()
    kind = (request.get_json(silent=True) or {}).get("kind")
    return resend_response(contract_id, signer_id, kind)


# --------------------------------------------------
# Folders (/api/dashboard/folders, logged-in users only)
# --------------------------------------------------

def _folder_name(payload):
    """Cleaned folder name, or (None, error response)."""
    name = " ".join(str((payload or {}).get("name") or "").split())
    if not name:
        return None, (jsonify({"error": "Please enter a folder name."}), 400)
    if len(name) > FOLDER_NAME_MAX:
        return None, (jsonify({"error": f"Folder names can be at most {FOLDER_NAME_MAX} characters."}), 400)
    return name, None


def _duplicate_folder():
    return jsonify({"error": "You already have a folder with that name."}), 409


@dashboard_bp.get("/folders")
@login_required
def list_folders():
    try:
        return jsonify({"folders": get_folders(current_user.id)}), 200
    except Exception as e:
        print("List folders error:", e, flush=True)
        return jsonify({"error": "Could not load your folders."}), 500


@dashboard_bp.post("/folders")
@login_required
def add_folder():
    name, error = _folder_name(request.get_json(silent=True))
    if error:
        return error
    try:
        return jsonify({"folder": create_folder(current_user.id, name)}), 201
    except pg_errors.UniqueViolation:
        return _duplicate_folder()
    except Exception as e:
        print("Create folder error:", e, flush=True)
        return jsonify({"error": "Could not create the folder."}), 500


@dashboard_bp.patch("/folders/<int:folder_id>")
@login_required
def update_folder(folder_id):
    name, error = _folder_name(request.get_json(silent=True))
    if error:
        return error
    try:
        folder = rename_folder(current_user.id, folder_id, name)
        if not folder:
            return jsonify({"error": "Folder not found."}), 404
        return jsonify({"folder": folder}), 200
    except pg_errors.UniqueViolation:
        return _duplicate_folder()
    except Exception as e:
        print("Rename folder error:", e, flush=True)
        return jsonify({"error": "Could not rename the folder."}), 500


@dashboard_bp.delete("/folders/<int:folder_id>")
@login_required
def remove_folder(folder_id):
    try:
        if not delete_folder(current_user.id, folder_id):
            return jsonify({"error": "Folder not found."}), 404
        return jsonify({"success": True}), 200
    except Exception as e:
        print("Delete folder error:", e, flush=True)
        return jsonify({"error": "Could not delete the folder."}), 500


@dashboard_bp.post("/contracts/move")
@login_required
def move_contracts():
    """Body: {"contract_ids": [..], "folder_id": <id> | null (unfiled)}."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Invalid request."}), 400
    folder_id = payload.get("folder_id")

    try:
        contract_ids = [int(value) for value in payload.get("contract_ids") or []]
        folder_id = None if folder_id is None else int(folder_id)
    except (TypeError, ValueError):
        return jsonify({"error": "Invalid contract or folder."}), 400

    if not contract_ids:
        return jsonify({"error": "No contracts selected."}), 400

    try:
        moved = move_contracts_to_folder(current_user.id, contract_ids, folder_id)
        if moved is None:
            return jsonify({"error": "Folder not found."}), 404
        return jsonify({"moved": moved, "folder_id": folder_id}), 200
    except Exception as e:
        print("Move contracts error:", e, flush=True)
        return jsonify({"error": "Could not move the contracts."}), 500
