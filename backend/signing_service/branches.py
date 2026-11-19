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
from signing_service.signature_proof import split_signed_pdf_file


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
    sanity_check,
    guest_access_email=None,
    app_base_url=None,
    language="en",
    user_id=None,
    reminders_enabled=False,
    reminder_interval_days=3,
    notify_sender=False,
):
  signSamePdf = str(signSamePdf).lower() == "true"
  waitForPdfApproval = str(waitForPdfApproval).lower() == "true"
  # Logged-in senders pass their id; otherwise look it up (None for guests).
  if user_id is None:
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

  # All mails for this contract use the sender's site language.
  update_contract(
      contract_id,
      language=language,
      reminders_enabled=bool(reminders_enabled),
      reminder_interval_days=int(reminder_interval_days),
      notify_sender=bool(notify_sender),
      app_base_url=app_base_url,
  )

  # Guest sender (no account): mail a link to a dashboard for this contract.
  if guest_access_email:
    try:
      token = create_contract_access_token(contract_id, guest_access_email)
      send_contract_access_link(
          guest_access_email,
          name,
          title,
          f"{app_base_url}/contract-access/{token}",
          language=language,
      )
    except Exception as exc:
      # The signing flow continues; the sender just won't get the link.
      print(
          f"[ERROR] send_contract_task [Contract ID: {contract_id}] "
          f"Could not send guest access link: {exc}",
          flush=True,
      )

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
def request_signer(signer_id, input_pdf_path=None, check_claim=True,
                   retry_reason=None, reminder=False):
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
      # Send only the document, not Signits' signature proof page.
      pdf_path, _ = split_signed_pdf_file(pdf_path)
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
        signer["mail_reference"],
        retry_reason=retry_reason,
        attempt=(signer.get("retries") or 0) + 1,
        reminder=reminder,
        language=signer.get("language") or "en",
    )
    
    update_contract(
      contract_id,
      pdf_path=pdf_path
    )

    update_signer(
        signer_id,
        status="awaiting_email",
        signits_contract_id=signits_contract_id,
        sent_pdf_path=pdf_path,
        mail_sent_at=utc_now(),
        next_check_at=utc_now() + timedelta(seconds=EMAIL_POLL_INTERVAL),
        last_checked_at=None,
        error=None,
    )
    increment_signer_counter(signer_id, "mail_sent_count")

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

def _mail_received_at(message_id):
  """When the signed reply arrived in Gmail (falls back to now)."""
  try:
    return get_message_received_at(message_id) or utc_now()
  except Exception as exc:
    print(f"[WARN] Could not read Gmail receive time for {message_id}: {exc}", flush=True)
    return utc_now()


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
    if signer["sanity_check"]:
      try:
        ok, reason = validate_received_pdf(signer["pdf_path"], received_pdf)
      except Exception as exc:
        print(f"sanity check crashed for signer {signer_id}: {exc}")
        ok, reason = False, "unreadable"
      print(f"sanity check for signer {signer_id}: ok={ok} reason={reason}")
      if not ok:
        update_signer(
            signer_id,
            next_check_at=(utc_now() + timedelta(seconds=EMAIL_POLL_INTERVAL)),
            last_checked_at=utc_now(),
            status="awaiting_email"
        )
        update_retries(signer_id)

        return request_signer(
            signer_id,
            signer["pdf_path"],
            check_claim=False,
            retry_reason=reason,
        )
      
    update_signer(
        signer_id,
        status="submitting_eid",
        received_pdf_path=received_pdf,
        mail_message_id=message_id,
        email_received_at=_mail_received_at(message_id),
        # New stage (MitID): its own reminders.
        reminder_count=0,
        last_reminder_at=None,
        next_check_at=(utc_now() + timedelta(seconds=EID_POLL_INTERVAL)),
        last_checked_at=utc_now(),
        error=None,
    )
    return _handle_submitting_to_signits(
        signer, signer_id, contract_id, received_pdf
    )
        

def send_eid_invitation(signer, signits_contract_id, signits_signers=None):
  """
  Mail the signer their Signits/MitID link via Brevo. Falls back to
  Signits' own mail if there is no link or our mail fails.
  """
  if signits_signers is None:
    signits_signers = check_signits_status(signits_contract_id).get("signers", [])

  sign_url = find_sign_url(signits_signers, signer["signer_mail"])
  channel = None

  if sign_url:
    try:
      send_mitid_invitation(
          signer["signer_mail"],
          signer["signer_name"],
          signer["title"],
          sign_url,
          language=signer.get("language") or "en",
      )
      channel = "brevo"
    except Exception as exc:
      print(f"[WARN] MitID invitation via Brevo failed ({exc}); asking Signits to send.", flush=True)

  if channel is None:
    resend_signits_invitation(signits_contract_id)
    channel = "signits"

  update_signer(signer["signer_id"], eid_sent_at=utc_now())
  increment_signer_counter(signer["signer_id"], "eid_sent_count")
  return channel


def _handle_submitting_to_signits(signer, signer_id, contract_id, received_pdf,
                                  skip_llm=False):
  try:
    print("llm check", signer["llm_check"])
    if signer["llm_check"] and not skip_llm:
      aux_info = [{
          "current_signer": {
              "name": signer["signer_name"],
              "mail": signer["signer_mail"],
              "position": signer["position"],
          }
      }] + get_all_signers_for_contract(signer["contract_id"]) + [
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

    # Signits' own invitation mail did not always arrive, so we send the
    # MitID link ourselves (same Brevo channel as the PDF mails).
    signits_contract_id, signits_signers = send_to_signits(
        signer["sign_method"],
        signer["signer_name"],
        signer["signer_mail"],
        received_pdf,
        signer["mail_reference"],
        send_email=False,
        return_signers=True,
    )
    update_contract_with_signits_id(contract_id, signits_contract_id)

    send_eid_invitation(signer, signits_contract_id, signits_signers)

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
        declined_at=utc_now(),
        next_check_at=(utc_now() + timedelta(seconds=EID_POLL_INTERVAL)),
        last_checked_at=utc_now(),
        error=detailed_error,
    )
    refresh_contract_status(signer["contract_id"])
    notify_sender_of(signer["contract_id"], "declined", signer_name=signer["signer_name"])
    return {"status": "declined", "error": detailed_error}

  if contract.get("status") == "signed" and contract.get("signed_pdf_ready"):
    try:
      signed_pdf = download_signits_pdf(
          signer["signits_contract_id"], signer["mail_reference"]
      )
      # Signits appends a "Signeringsbevis" page. Keep it aside (it stays
      # available from Signits per signer) and pass on only the document,
      # so the next signer does not sign the previous proofs.
      signed_pdf, _proof_pdf = split_signed_pdf_file(signed_pdf)
      update_past_contracts(contract_id, signer["signits_contract_id"])

      update_signer(
          signer_id,
          status="completed",
          signed_pdf_path=signed_pdf,
          # The real MitID approval time from Signits, not our poll time.
          signed_at=(
              signits_signer_signed_at(contract, signer["signer_mail"])
              or utc_now()
          ),
          next_check_at=(utc_now() + timedelta(seconds=EID_POLL_INTERVAL)),
          last_checked_at=utc_now(),
          error=None,
      )

      refresh_contract_status(signer["contract_id"])
      notify_sender_of(signer["contract_id"], "completed")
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


# --------------------------------------------------
# Manual resend from the dashboard
# --------------------------------------------------

# The route moves the signer to "resending" first (atomically, see
# RESEND_*_FROM in utils) so a double click or the beat worker cannot start
# a second resend at the same time.
@celery.task(name="signing.resend_signer")
def resend_signer_task(signer_id, kind, previous_status):
  """
  kind="mail": mail the PDF again; the signer has to sign it and reply.
  kind="eid":  the signer already returned a signed PDF by mail. Either
               re-send the MitID link for the open Signits contract, or (after
               a decline) create a new Signits contract from the received PDF.
  """
  signer = get_signer(signer_id)
  if not signer:
    return {"status": "signer_not_found"}

  contract_id = signer["contract_id"]

  try:
    if kind == "mail":
      if signer.get("received_pdf_path"):
        # Ignore the reply we already used: only a newer reply counts.
        update_retries(signer_id)

      update_signer(
          signer_id,
          received_pdf_path=None,
          mail_message_id=None,
          email_received_at=None,
          eid_sent_at=None,
          declined_at=None,
          reminder_count=0,
          last_reminder_at=None,
      )
      return request_signer(
          signer_id,
          signer.get("sent_pdf_path") or signer["pdf_path"],
          check_claim=False,
          reminder=True,
      )

    if kind == "eid":
      signits_id = signer.get("signits_contract_id")
      has_open_signits = (
          previous_status == "awaiting_eid_approval"
          and signits_id
          and str(signits_id) != "NO_ID"
      )

      if has_open_signits:
        send_eid_invitation(signer, signits_id)
        update_signer(
            signer_id,
            status="awaiting_eid_approval",
            next_check_at=utc_now() + timedelta(seconds=EID_POLL_INTERVAL),
            error=None,
        )
        refresh_contract_status(contract_id)
        return {"status": "awaiting_eid_approval", "resent": "invitation"}

      # Declined (or never reached Signits): new Signits contract from the
      # PDF the signer already returned. The LLM check already passed.
      update_signer(signer_id, declined_at=None, reminder_count=0, last_reminder_at=None)
      return _handle_submitting_to_signits(
          signer, signer_id, contract_id, signer["received_pdf_path"],
          skip_llm=True,
      )

    raise ValueError(f"Unknown resend kind: {kind}")

  except Exception as exc:
    detailed_error = f"resend_signer [Signer ID: {signer_id}, kind={kind}] failed: {exc}"
    print(f"[ERROR] {detailed_error}", flush=True)
    # Put the signer back where it was so the sender can try again.
    update_signer(
        signer_id,
        status=previous_status,
        next_check_at=utc_now() + timedelta(seconds=EID_POLL_INTERVAL),
        error=detailed_error,
    )
    refresh_contract_status(contract_id)
    return {"error": detailed_error}



# --------------------------------------------------
# Notifications to the sender
# --------------------------------------------------

def notify_sender_of(contract_id, kind, signer_name=None):
  """
  Mail the sender when the contract is fully signed ("completed") or a signer
  declined ("declined"). Only if the sender asked for it (contracts.
  notify_sender). Never raises: a failed mail must not break signing.
  """
  try:
    info = get_contract_notification_info(contract_id)
    if not info or not info["notify_sender"] or not info["sender_mail"]:
      return

    language = info["language"] or "en"

    if kind == "completed":
      if str(info["status"]).lower() not in ("completed", "signed"):
        return
      # Only one "all signed" mail per contract.
      if not mark_completion_notified(contract_id):
        return
      subject = mail_text(language, "notify_completed_subject", title=info["title"])
      body = mail_text(language, "notify_completed_body", title=info["title"])
    elif kind == "declined":
      subject = mail_text(language, "notify_declined_subject", title=info["title"])
      body = mail_text(
          language,
          "notify_declined_body",
          title=info["title"],
          signer=signer_name or mail_text(language, "unknown_signer"),
      )
    else:
      return

    # Account holders get a button to the app; guests use their private link.
    if info["user_id"] and info["app_base_url"]:
      paragraphs = [body]
      button = (mail_text(language, "notify_open_dashboard"), info["app_base_url"])
    else:
      paragraphs = [body, mail_text(language, "notify_guest_link")]
      button = None

    send_sender_notification(
        info["sender_mail"],
        info["sender_name"],
        subject,
        paragraphs,
        button=button,
        language=language,
    )
  except Exception as exc:
    print(f"[WARN] notify_sender_of({contract_id}, {kind}) failed: {exc}", flush=True)


# --------------------------------------------------
# Automatic reminders
# --------------------------------------------------

@celery.task(name="signing.send_due_reminders")
def send_due_reminders_task():
  """Beat: claim signers whose reminder is due and send them one."""
  claimed = claim_due_reminders(MAX_AUTO_REMINDERS, REMINDER_DAY_SECONDS)
  for signer_id, status in claimed:
    send_signer_reminder_task.delay(signer_id, status)
  return {"reminders": len(claimed)}


@celery.task(name="signing.send_signer_reminder")
def send_signer_reminder_task(signer_id, status):
  """
  awaiting_email:        mail the PDF again as a reminder.
  awaiting_eid_approval: send the MitID link again.
  Skipped if the signer moved on in the meantime.
  """
  signer = get_signer(signer_id)
  if not signer or signer["status"] != status:
    return {"status": "skipped"}

  try:
    if status == "awaiting_email":
      send_pdf_for_signing(
          signer.get("sent_pdf_path") or signer["pdf_path"],
          signer["title"],
          signer["sender_name"],
          signer["sender_mail"],
          signer["sign_method"],
          signer["signer_name"],
          signer["signer_mail"],
          signer["mail_reference"],
          reminder=True,
          language=signer.get("language") or "en",
      )
      increment_mail_sent_count(signer_id)

    elif status == "awaiting_eid_approval":
      signits_id = signer.get("signits_contract_id")
      if not signits_id or str(signits_id) == "NO_ID":
        return {"status": "skipped", "reason": "no Signits contract"}
      send_eid_invitation(signer, signits_id)

    return {"status": "sent", "signer_id": signer_id, "stage": status}

  except Exception as exc:
    print(f"[WARN] Reminder for signer {signer_id} failed: {exc}", flush=True)
    return {"status": "failed", "error": str(exc)}
