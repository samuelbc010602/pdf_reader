from datetime import datetime, timedelta, timezone
from contextlib import closing
from celery_app import celery

from database import *
from api_handlers.gmail_handle import *
from api_handlers.signits_handle import *
from mcp_server.llm_wrapper import *

from signing_service.branches import _handle_awaiting_email_stage, _handle_awaiting_user_confirmation_stage, _handle_awaiting_eid_approval_stage, notify_sender_of, cleanup_if_contract_completed, _handle_stuck_submission
from signing_service.utils import conv_bool,utc_now
from config import *

# --------------------------------------------------
# CHECK ONE SIGNER
# --------------------------------------------------

import asyncio
from datetime import timedelta
from health import record_heartbeat


@celery.task(name="signing.check_signer")
def check_signer(signer_id):
  #print("in check_signer with signer_id",signer_id)
  #print("\n" + "=" * 90, flush=True)
  #print(f"[CHECK_SIGNER] STARTING TASK FOR SIGNER {signer_id}", flush=True)
  #print("=" * 90, flush=True)

  contract_id = get_id_from_signer(int(signer_id))
  signits_contract_id = get_id_from_signer(int(signer_id), signits=True)
  signer = get_signer(signer_id)

  if not signer:
    #print(f"[ERROR] Signer {signer_id} NOT FOUND. Aborting task.", flush=True)
    return {"status": "signer_not_found"}

  signer["llm_check"] = conv_bool(signer["llm_check"])

  #print(f"this is the signer for signer_id = {signer_id}", signer)
  #print(f"[INIT] Contract ID: {contract_id}", flush=True)
  #print(f"[INIT] SIGNITS Contract ID: {signits_contract_id}", flush=True)

  current_status = signer["status"]
  #print(f"\n[BRANCH] Evaluating current status: '{current_status}'", flush=True)

  if current_status == "awaiting_email":
    return _handle_awaiting_email_stage(
        signer, signer_id, contract_id, signits_contract_id
    )

  elif "awaiting_user_confirmation" in current_status:
    return _handle_awaiting_user_confirmation_stage(
        signer, signer_id, contract_id, signits_contract_id
    )

  elif "awaiting_eid_approval" in current_status:
    return _handle_awaiting_eid_approval_stage(
        signer, signer_id, contract_id, signits_contract_id
    )

  elif current_status == "submitting_eid":
    # Only due when its lease ran out: retry the submission.
    return _handle_stuck_submission(
        signer, signer_id, contract_id, signits_contract_id
    )

  return {"status": current_status}

def _record_direct_signatures(contract_id, signits_contract):
    try:
        for signer_id, mail, _status, signed_at in get_contract_signer_mails(contract_id):
            if signed_at:
                continue
            signed = signits_signer_signed_at(signits_contract, mail)
            if signed:
                update_signer(signer_id, signed_at=signed)
    except Exception as exc:
        # Display only: never let this break the status poll.
        print(f"[WARN] Could not record signer times for contract {contract_id}: {exc}", flush=True)


@celery.task(
    name="signing.check_contract"
)
def check_contract(check_id):
    #print("check_contract with",check_id)
    signits_contract_id = get_id_from_contract(check_id)
    signits_contract = check_signits_status(signits_contract_id)
    status = signits_contract["status"]
    update_contract(
       check_id,
       status=status,
       signits_next_check_at=utc_now() + timedelta(seconds=EID_POLL_INTERVAL),
       signits_last_checked_at=utc_now(),
    )

    # Record who has signed so far, so the dashboard can show each signer
    # (the signer rows themselves stay 'queued' in the direct flow).
    _record_direct_signatures(check_id, signits_contract)

    # Direct (one Signits contract for everyone): tell the sender.
    if status == "signed":
      # Stored as "completed" like the per-signer flow (also ends polling).
      update_contract(check_id, status="completed")
      notify_sender_of(check_id, "completed")
      cleanup_if_contract_completed(check_id)
    elif status == "declined":
      notify_sender_of(check_id, "declined")

    return {
        "status":"completed" if status == "signed" else status
    }

@celery.task(
    name="signing.dispatch_due_signers"
)
def dispatch_due_signers():
    # Proves to /api/health that beat and the worker are both running.
    record_heartbeat()

    # Claim up to 100 signers that need checking.
    # Database locking prevents duplicate claims.
    ids_to_check = claim_due_signers(
        limit=DISPATCH_BATCH_SIZE,
        lease_seconds=TASK_LEASE_SECONDS
    )

    for pair in ids_to_check:
        check_type, check_id = pair
        if check_type == "contract":
            check_contract.delay(check_id)
        else:
            check_signer.delay(check_id)

    #print(
    #    f"Dispatching these ids {ids_to_check}",
    #    flush=True
    #)

    return {
        "dispatched": len(ids_to_check)
    }

# --------------------------------------------------
# CELERY BEAT SCHEDULE
# --------------------------------------------------

celery.conf.beat_schedule = {
    **(celery.conf.beat_schedule or {}),

    # Together with EMAIL_POLL_INTERVAL / EID_POLL_INTERVAL (config.py) this
    # sets how quickly a reply or MitID signature shows on the dashboard.
    "dispatch-due-signers-every-5-seconds": {
        "task": "signing.dispatch_due_signers",
        "schedule": 5.0
    },

    # Automatic reminders (signing.send_due_reminders in branches.py).
    "send-due-reminders-every-minute": {
        "task": "signing.send_due_reminders",
        "schedule": 60.0
    },

    # Safety net for the encrypted working PDFs (document_store.py).
    "purge-expired-documents-daily": {
        "task": "signing.purge_expired_documents",
        "schedule": 24 * 60 * 60.0
    },
}