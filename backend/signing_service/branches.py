from datetime import timedelta, timezone
import asyncio
from celery_app import celery
from config import *
from database import *
from api_handlers.gmail_handle import *
from api_handlers.signits_handle import *
from signing_service.mcp_handlers import *
from signing_service.mcp_handlers import handle_signer_branch
from signing_service.utils import *


# called from send_contract route
@celery.task(bind=True, name="signing.send_contract")
def send_contract_task(
    self,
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
    sanity_check
):
  signSamePdf = str(signSamePdf).lower() == "true"
  waitForPdfApproval = str(waitForPdfApproval).lower() == "true"
  user_id = get_userid(name, mail)

  if not signers:
    raise ValueError(
        "send_contract_task error: At least one signer is required."
    )

  self.update_state(state="PROGRESS", meta={"message": "Creating contract"})

  try:
    # Create contract and all signer records in PostgreSQL.
    contract_id, signer_ids = create_contract_in_db(
        user_id=user_id,
        title=title,
        name=name,
        mail=mail,
        sign_method=sign_method,
        ordering_matters=ordering_matters,
        pdf_path=pdf_path,
        signers=signers,
        signSamePdf=signSamePdf,
        waitForPdfApproval=waitForPdfApproval,
        llm_signing_prompt=llm_signing_prompt,
        llm_check=llm_check,
        sanity_check=sanity_check
    )
  except Exception as exc:
    raise RuntimeError(
        f"send_contract_task -> create_contract_in_db failed: {exc}"
    ) from exc

  if waitForPdfApproval:
    if ordering_matters:
      # Start with the first signer, subsequent signers will be triggered sequentially
      request_signer.delay(signer_ids[0])
    else:
      # Send requests to all signers simultaneously
      for signer_id in signer_ids:
        request_signer.delay(signer_id)
  else:
    signer_names = [x.get("name") for x in signers]
    signer_mails = [x.get("mail") for x in signers]

    try:
      signits_contract_id = send_to_signits(
          sign_method, signer_names, signer_mails, pdf_path, title
      )
      update_contract_with_signits_id(contract_id, signits_contract_id)
    except Exception as exc:
      raise RuntimeError(
          f"send_contract_task -> waitForPdfApproval=False (Direct Signits send)"
          f" failed: {exc}"
      ) from exc

  return {
      "contract_id": contract_id,
      "status": "pending",
      "total_signers": len(signer_ids),
  }


@celery.task(name="signing.request_signer")
def request_signer(signer_id, input_pdf_path=None,check_claim=True):
  print("in request_signer, with input_pdf_path",input_pdf_path,"and check_claim",check_claim)
  try:
    contract_id = get_id_from_signer(int(signer_id))
    signits_contract_id = get_id_from_signer(int(signer_id), signits=True)
  except Exception as exc:
    return {
        "error": (
            f"request_signer [ID: {signer_id}] -> Failed fetching signer/contract"
            f" IDs: {exc}"
        )
    }

  signer = get_signer(signer_id)

  if not signer:
    return {
        "status": "signer_not_found",
        "error": f"request_signer [ID: {signer_id}] -> Signer not found in DB",
    }
  if check_claim:
    claimed = claim_signer(signer_id)
    if not claimed:
      return {
          "status": "already_started",
          "error": (
              f"request_signer [ID: {signer_id}] -> Signer process was already"
              " claimed/started"
          ),
      }
  print("trying to send")
  try:
    if input_pdf_path != None:
      # Use the PDF signed by the previous signer.
      pdf_path = input_pdf_path
    elif signits_contract_id != "NO_ID":
      pdf_path = download_signits_pdf(int(signits_contract_id), contract_id)
    else:
      # First signer: use the original uploaded PDF.
      pdf_path = signer["pdf_path"]
    print("sending pdf for signing")
    send_pdf_for_signing(
        pdf_path,
        signer["title"],
        signer["sender_name"],
        signer["sender_mail"],
        signer["sign_method"],
        signer["signer_name"],
        signer["signer_mail"],
        signer["mail_reference"]
    )
    
    update_contract(
      contract_id,
      pdf_path=pdf_path
    )

    update_signer(
        signer_id,
        status="awaiting_email",
        signits_contract_id=signits_contract_id,
        mail_sent_at=utc_now(),
        next_check_at=utc_now() + timedelta(seconds=EMAIL_POLL_INTERVAL),
        last_checked_at=None,
        error=None,
    )

    refresh_contract_status(signer["contract_id"])

    return {"status": "awaiting_email", "signer_id": signer_id}

  except Exception as exc:
    detailed_error = (
        f"request_signer [ID: {signer_id}, Contract: {contract_id}] Branch"
        f" Exception: {exc}"
    )

    update_signer(
        signer_id,
        status="awaiting_email",
        next_check_at=utc_now() + timedelta(seconds=EMAIL_POLL_INTERVAL),
        error=detailed_error,
    )

    refresh_contract_status(signer["contract_id"])

    return {"error": detailed_error}

def _handle_awaiting_email_stage(
    signer, signer_id, contract_id, signits_contract_id
):
  print("in _handle_awaiting_email_stage")
  try:
    received_pdf, message_id = check_for_signed_pdf(
        signer["signer_mail"], signer["mail_reference"],retries=signer["retries"]
    )    
  except Exception as exc:
    detailed_error = (
        f"_handle_awaiting_email_stage [Signer ID: {signer_id}] Gmail check"
        f" failed: {exc}"
    )
    update_signer(
        signer_id,
        next_check_at=(utc_now() + timedelta(seconds=60)),
        last_checked_at=utc_now(),
        error=detailed_error,
    )
    return {"status": "gmail_check_failed", "error": detailed_error}

  if not received_pdf:
    update_signer(
        signer_id,
        next_check_at=(utc_now() + timedelta(seconds=EMAIL_POLL_INTERVAL)),
        last_checked_at=utc_now(),
    )
    return {"status": "still_awaiting_email"}
  else:
    print("checking for sanity check",signer["sanity_check"])
    if signer["sanity_check"]:
      print('taking branch ',not check_empty_pdf(signer["pdf_path"], received_pdf))
      if not check_empty_pdf(signer["pdf_path"], received_pdf):
        update_signer(
            signer_id,
            next_check_at=(utc_now() + timedelta(seconds=EMAIL_POLL_INTERVAL)),
            last_checked_at=utc_now(),
            status="awaiting_email"
        )
        update_retries(signer_id)
        
        return request_signer(signer_id,signer["pdf_path"],check_claim=False)
      
    update_signer(
        signer_id,
        status="submitting_eid",
        received_pdf_path=received_pdf,
        mail_message_id=message_id,
        next_check_at=(utc_now() + timedelta(seconds=EID_POLL_INTERVAL)),
        last_checked_at=utc_now(),
        error=None,
    )
    return _handle_submitting_to_signits(
        signer, signer_id, contract_id, received_pdf
    )
        

def _handle_submitting_to_signits(signer, signer_id, contract_id, received_pdf):
  try:
    print("llm check", signer["llm_check"])
    if signer["llm_check"]:
      aux_info = get_all_signers_for_contract(signer["contract_id"]) + [
          get_contract_options(signer["contract_id"])
      ]
      #print("after retrieving aux_info")

      llm_answer = asyncio.run(
          handle_signer_branch(
              received_pdf, signer["llm_signing_prompt"], aux_info=aux_info
          )
      )
      
      #print("got llm answer, with status llm_answer status",llm_answer["status"])
      
      if llm_answer["status"] == "stop":
        update_signer(
            signer_id,
            status="awaiting_user_confirmation",
            next_check_at=(utc_now() + timedelta(seconds=EID_POLL_INTERVAL)),
            error=None,
            llm_status=llm_answer["output"],
        )
        try:
          set_wait_confirmation(contract_id,True)
        except Exception as exc:
          raise Exception(f"caught error {exc} when trying to set confirmation for {contract_id}")
        return {"status": "awaiting_user_confirmation"}
      else: #llm_answer["status"] == "continue"
        update_signer(signer_id, llm_status=llm_answer["output"])

    signits_contract_id = send_to_signits(
        signer["sign_method"],
        signer["signer_name"],
        signer["signer_mail"],
        received_pdf,
        signer["mail_reference"],
    )
    update_contract_with_signits_id(contract_id, signits_contract_id)

    update_signer(
        signer_id,
        status="awaiting_eid_approval",
        signits_contract_id=signits_contract_id,
        next_check_at=(utc_now() + timedelta(seconds=EID_POLL_INTERVAL)),
        error=None,
    )

    refresh_contract_status(signer["contract_id"])

    return {
        "status": "awaiting_eid_approval",
        "signits_contract_id": signits_contract_id,
    }

  except Exception as exc:
    detailed_error = (
        f"_handle_submitting_to_signits [Signer ID: {signer_id}] Branch"
        f" Exception: {exc}"
    )
    update_signer(
        signer_id,
        status="awaiting_eid_approval",
        next_check_at=(utc_now() + timedelta(seconds=EID_POLL_INTERVAL)),
        error=detailed_error,
    )
    refresh_contract_status(signer["contract_id"])
    return {"error": detailed_error}


def _handle_awaiting_user_confirmation_stage(
    signer, signer_id, contract_id, signits_contract_id
):
  #print("in _handle_awaiting_user_confirmation_stage")
  try:
    res = conv_bool(check_wait_confirmation(contract_id))
    #print("this is user confirmation",res)
    if res:
      update_signer(
          signer_id,
          status="awaiting_user_confirmation",
          signits_contract_id=signits_contract_id,
          next_check_at=(utc_now() + timedelta(seconds=EID_POLL_INTERVAL)),
          error=None,
      )
      return {"status": "still waiting to proceed"}
    else:
      update_signer(
          signer_id,
          status="awaiting_email",
          signits_contract_id=signits_contract_id,
          next_check_at=(utc_now() + timedelta(seconds=EID_POLL_INTERVAL)),
          error=None
      )
      update_contract(
        contract_id,
        llm_check=False
      )
      return {"status": f"got confirmation for contract_id {contract_id} for signer {signer_id} and setting llm_check to false"}
      
  except Exception as exc:
    detailed_error = (
        f"_handle_awaiting_user_confirmation_stage [Signer ID: {signer_id}]"
        f" Branch Exception: {exc}"
    )
    update_signer(signer_id, error=detailed_error)
    return {"error": detailed_error}


def _handle_awaiting_eid_approval_stage(
    signer, signer_id, contract_id, signits_contract_id
):
  try:
    contract = check_signits_status(signer["signits_contract_id"])
  except Exception as exc:
    detailed_error = (
        f"_handle_awaiting_eid_approval_stage [Signer ID: {signer_id}] SIGNITS"
        f" status check failed: {exc}"
    )
    update_signer(
        signer_id,
        next_check_at=(utc_now() + timedelta(seconds=60)),
        last_checked_at=utc_now(),
        error=detailed_error,
    )
    return {"status": "signits_check_failed", "error": detailed_error}

  if contract.get("status") in ("declined", "cancelled"):
    status_msg = contract.get("status")
    detailed_error = (
        f"_handle_awaiting_eid_approval_stage [Signer ID: {signer_id}] Contract"
        f" was {status_msg} by signer in SIGNITS branch"
    )
    update_signer(
        signer_id,
        status="declined",
        next_check_at=(utc_now() + timedelta(seconds=EID_POLL_INTERVAL)),
        last_checked_at=utc_now(),
        error=detailed_error,
    )
    refresh_contract_status(signer["contract_id"])
    return {"status": "declined", "error": detailed_error}

  if contract.get("status") == "signed" and contract.get("signed_pdf_ready"):
    try:
      signed_pdf = download_signits_pdf(
          signer["signits_contract_id"], signer["mail_reference"]
      )
      update_past_contracts(contract_id, signer["signits_contract_id"])

      update_signer(
          signer_id,
          status="completed",
          signed_pdf_path=signed_pdf,
          next_check_at=(utc_now() + timedelta(seconds=EID_POLL_INTERVAL)),
          last_checked_at=utc_now(),
          error=None,
      )

      refresh_contract_status(signer["contract_id"])
      _trigger_next_signer_if_needed(signer, contract_id, signed_pdf)

      return {"status": "completed", "signed_pdf_path": signed_pdf}
    except Exception as exc:
      detailed_error = (
          f"_handle_awaiting_eid_approval_stage [Signer ID: {signer_id}] PDF"
          f" Download/Completion branch failed: {exc}"
      )
      update_signer(signer_id, error=detailed_error)
      return {"error": detailed_error}

  update_signer(
      signer_id,
      next_check_at=(utc_now() + timedelta(seconds=EID_POLL_INTERVAL)),
      last_checked_at=utc_now(),
      error=None,
  )
  return {"status": "still_awaiting_eid"}


def _trigger_next_signer_if_needed(signer, contract_id, signed_pdf):
  try:
    ordering_matters = signer["ordering_matters"]
    sign_same_pdf = signer.get("signsamepdf") or signer.get("signSamePdf")

    if ordering_matters:
      next_signer_id = get_next_ordered_signer(contract_id)

      if next_signer_id is not None:
        if sign_same_pdf:
          request_signer.delay(next_signer_id, signed_pdf)
        else:
          request_signer.delay(next_signer_id)
  except Exception as exc:
    # Log or handle downstream triggering error explicitly
    print(
        f"[ERROR] _trigger_next_signer_if_needed [Contract ID: {contract_id}]:"
        f" {exc}",
        flush=True,
    )