# routes/contract_access_routes.py
#
# Guest access to a single contract via the link mailed to a sender who
# did not log in (/contract-access/<token> in the frontend).
#
# Mirrors the logged-in dashboard API under
#   /api/contract-access/<token>/...
# but every request is limited to the contract the token belongs to.

from flask import Blueprint, jsonify, request

from database import get_contract_id_for_token
from routes.dashboard_routes import (
    contracts_payload,
    contract_pdf_response,
    signer_pdf_response,
    llm_status_response,
    proceed_response,
    confirm_response,
    resend_response,
)

contract_access_bp = Blueprint("contract_access", __name__)


def _resolve(token, contract_id=None):
    """
    Return (allowed_contract_id, error_response).
    If contract_id is given it must match the token's contract.
    """
    allowed = get_contract_id_for_token(token)

    if allowed is None:
        return None, (jsonify({
            "error": "This contract link is invalid or has expired."
        }), 404)

    if contract_id is not None and int(contract_id) != int(allowed):
        return None, (jsonify({"error": "Contract not found."}), 404)

    return allowed, None


@contract_access_bp.get("/<token>/contracts")
def guest_contracts(token):
    contract_id, error = _resolve(token)
    if error:
        return error
    try:
        return jsonify(contracts_payload("c.contract_id = %s", (contract_id,))), 200
    except Exception as e:
        print("Guest contract error:", e)
        return jsonify({"error": "Could not retrieve the contract."}), 500


@contract_access_bp.get("/<token>/contracts/<int:contract_id>/pdf")
def guest_contract_pdf(token, contract_id):
    _, error = _resolve(token, contract_id)
    return error or contract_pdf_response(contract_id, request.args.get("variant", "full"))


@contract_access_bp.get("/<token>/contracts/<int:contract_id>/llm")
def guest_llm_status(token, contract_id):
    _, error = _resolve(token, contract_id)
    return error or llm_status_response(contract_id)


@contract_access_bp.get("/<token>/contracts/<int:contract_id>/signers/<int:signer_id>/pdf")
def guest_signer_pdf(token, contract_id, signer_id):
    _, error = _resolve(token, contract_id)
    return error or signer_pdf_response(contract_id, signer_id, request.args.get("variant", "document"))


@contract_access_bp.post("/<token>/contracts/<int:contract_id>/signers/<int:signer_id>/proceed")
def guest_proceed(token, contract_id, signer_id):
    _, error = _resolve(token, contract_id)
    return error or proceed_response(contract_id, signer_id)


@contract_access_bp.post("/<token>/contracts/<int:contract_id>/confirm")
def guest_confirm(token, contract_id):
    _, error = _resolve(token, contract_id)
    return error or confirm_response(contract_id)


@contract_access_bp.post("/<token>/contracts/<int:contract_id>/signers/<int:signer_id>/resend")
def guest_resend(token, contract_id, signer_id):
    _, error = _resolve(token, contract_id)
    kind = (request.get_json(silent=True) or {}).get("kind")
    return error or resend_response(contract_id, signer_id, kind)
