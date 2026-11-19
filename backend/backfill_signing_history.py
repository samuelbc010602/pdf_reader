"""
One-off: fill in signing history timestamps for signers that went through
the flow before those columns existed.

  email_received_at <- Gmail internalDate of the stored reply (mail_message_id)
  eid_sent_at       <- Signits contract created_at
  signed_at         <- Signits signer signed_at (MitID approval)

Only empty columns are filled; safe to run more than once.
Run from backend/:  python backfill_signing_history.py
"""

from api_handlers.gmail_handle import get_message_received_at
from api_handlers.signits_handle import (
    check_signits_status,
    parse_signits_time,
    signits_signer_signed_at,
)
from database import ensure_signer_history_schema, execute_query, update_signer


def main():
    ensure_signer_history_schema()

    signers = execute_query("""
        SELECT signer_id, status, signer_mail, mail_message_id,
               signits_contract_id, email_received_at, eid_sent_at, signed_at
        FROM contract_signers
        WHERE (email_received_at IS NULL AND mail_message_id IS NOT NULL)
           OR (status IN ('awaiting_eid_approval', 'completed', 'declined')
               AND (eid_sent_at IS NULL
                    OR (status = 'completed' AND signed_at IS NULL)))
        ORDER BY signer_id
    """, fetchall=True)

    print(f"{len(signers)} signer(s) to check")

    for (signer_id, status, mail, message_id, signits_id,
         email_received_at, eid_sent_at, signed_at) in signers:
        fields = {}

        if email_received_at is None and message_id:
            try:
                fields["email_received_at"] = get_message_received_at(message_id)
            except Exception as exc:
                print(f"  signer {signer_id}: Gmail lookup failed: {exc}")

        has_signits = signits_id and str(signits_id) != "NO_ID"
        if has_signits and status in ("awaiting_eid_approval", "completed", "declined"):
            try:
                contract = check_signits_status(signits_id)
                if eid_sent_at is None:
                    fields["eid_sent_at"] = parse_signits_time(contract.get("created_at"))
                if status == "completed" and signed_at is None:
                    fields["signed_at"] = signits_signer_signed_at(contract, mail)
            except Exception as exc:
                print(f"  signer {signer_id}: Signits lookup failed: {exc}")

        fields = {k: v for k, v in fields.items() if v is not None}
        if fields:
            update_signer(signer_id, **fields)
            print(f"  signer {signer_id}: set {', '.join(fields)}")
        else:
            print(f"  signer {signer_id}: nothing found")


if __name__ == "__main__":
    main()
