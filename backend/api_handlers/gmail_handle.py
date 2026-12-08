import os
import re
import base64
from pathlib import Path
from email.utils import parseaddr

import requests

from mail_i18n import mail_text, retry_reason_text
from document_store import load_pdf

from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent

# Application secrets
SECRET_KEY = os.environ["SECRET_KEY"]

BREVO_API_KEY = os.getenv("BREVO_API_KEY")
SIGNITS_API_KEY = os.getenv("SIGNITS_API_KEY")

SCOPES = [
    "https://www.googleapis.com/auth/gmail.readonly"
]

# File storage
PDF_DIR = BASE_DIR / "test_files"
RECEIVED_DIR = BASE_DIR / "received_emails"

PDF_DIR.mkdir(exist_ok=True)
RECEIVED_DIR.mkdir(exist_ok=True)

# Polling configuration
SIGNITS_POLL_INTERVAL = 15
SIGNITS_MAX_WAIT_SECONDS = 30 * 60

POLL_INTERVAL = 10
MAX_WAIT_SECONDS = 30 * 60

SIGNITS_BASE_URL = os.getenv("SIGNITS_BASE_URL", "https://sign.signits.dk")
# Overridable so a test setup can capture mails locally instead of sending them.
BREVO_API_URL = os.getenv("BREVO_API_URL", "https://api.brevo.com/v3/smtp/email")

# One place for the sender (config.py, SENDER_NAME / SENDER_EMAIL env vars).
from config import SENDER_NAME, SENDER_EMAIL

GOOGLE_ACCOUNT_EMAIL = "samuelcadell1@gmail.com"

BASE_DIR = Path(__file__).resolve().parent

CREDENTIALS_FILE = BASE_DIR / "credentials.json"
TOKEN_FILE = BASE_DIR / "token.json"

def read_pdf(pdf_ref):
    """PDF bytes from a document reference ("doc:<id>") or a legacy path."""
    return load_pdf(pdf_ref)


def safe_filename(value):

    return re.sub(
        r"[^a-zA-Z0-9._-]",
        "_",
        str(value)
    )
    

# --------------------------------------------------
# GOOGLE OAUTH
# --------------------------------------------------

def get_gmail_service():

    creds = None

    if TOKEN_FILE.exists():

        creds = Credentials.from_authorized_user_file(
            str(TOKEN_FILE),
            SCOPES
        )

    if not creds:
        raise RuntimeError(
            "Gmail OAuth token not found. "
            "Authorize Gmail before starting Celery workers."
        )

    if not creds.valid:

        if creds.expired and creds.refresh_token:

            creds.refresh(Request())

            with open(TOKEN_FILE, "w") as token:
                token.write(creds.to_json())

        else:
            raise RuntimeError(
                "Gmail OAuth credentials are invalid. "
                "Reauthorize Gmail before starting workers."
            )

    service = build(
        "gmail",
        "v1",
        credentials=creds,
        cache_discovery=False
    )

    return service

# --------------------------------------------------
# SEND EMAIL THROUGH BREVO
# --------------------------------------------------

def send_pdf_for_signing(
    pdf_path,
    title,
    username,
    mail,
    sign_method,
    signer_name,
    signer_email,
    reference,
    retry_reason=None,
    attempt=1,
    reminder=False,
    language="en",
):
    """Mails the PDF to a signer, in the contract's language.

    reminder=True sends a reminder (the sender re-sent the request from the
    dashboard, e.g. because the signer has not answered or declined MitID).

    retry_reason is a reason code from mail_i18n (retry_reasons) or free
    text. When set, the mail explains why the previous reply was rejected
    and asks the signer to try again.
    """

    if not BREVO_API_KEY:
        raise RuntimeError("BREVO_API_KEY is not set.")

    pdf_bytes = read_pdf(pdf_path)

    # The [REF:...] tag is how replies are matched; keep it in every subject.
    subject = mail_text(language, "signing_subject", title=title, reference=reference)
    greeting = mail_text(language, "greeting", name=signer_name or "")
    regards = mail_text(language, "regards")

    if retry_reason:
        message = mail_text(
            language,
            "retry_body",
            explanation=retry_reason_text(language, retry_reason),
            reference=reference,
            attempt=attempt,
        )
        subject = mail_text(language, "retry_subject_prefix") + subject
    elif reminder:
        message = mail_text(language, "reminder_body", reference=reference)
        subject = mail_text(language, "reminder_subject_prefix") + subject
    else:
        message = mail_text(language, "signing_body", reference=reference)

    body = f"{greeting}\n\n{message}\n\n{regards}"
    html_body = _html_mail(
        [greeting, *message.split("\n\n")],
        regards_html=mail_text(language, "regards_html"),
    )

    payload = {

        "sender": {
            "name": SENDER_NAME,
            "email": SENDER_EMAIL
        },

        "to": [
            {"email": signer_email}
        ],

        "replyTo": {
            "email": SENDER_EMAIL,
            "name": SENDER_NAME
        },

        "subject": subject,

        "textContent": body,

        # Readable on phones too (the text version stays for plain clients).
        "htmlContent": html_body,

        "attachment": [
            {
                "name": f"{safe_filename(reference)}.pdf",
                "content": base64.b64encode(
                    pdf_bytes
                ).decode("utf-8")
            }
        ]
    }

    response = requests.post(
        BREVO_API_URL,

        headers={
            "api-key": BREVO_API_KEY,
            "Content-Type": "application/json"
        },

        json=payload,
        timeout=30
    )

    print("BREVO STATUS:", response.status_code, flush=True)
    print("BREVO RESPONSE:", response.text, flush=True)

    response.raise_for_status()

    result = response.json()

    print("BREVO MESSAGE ID:", result.get("messageId"), flush=True)

    print(
        f"Signing email accepted by Brevo for {signer_email}. "
        f"Reference: {reference}",
        flush=True
    )

    return subject


# --------------------------------------------------
# SIGNING PAGE LINK (no attachment)
# --------------------------------------------------

def send_signing_link(
    sign_link,
    title,
    sender_name,
    signer_name,
    signer_email,
    reminder=False,
    password_required=False,
    language="en",
):
    """
    Invite a signer to the signing page. The PDF is never attached: the
    signer opens it on the page (it stays encrypted in our database), so
    the mail service never holds a copy of the contract.
    """
    if not BREVO_API_KEY:
        raise RuntimeError("BREVO_API_KEY is not set.")

    def text(key, **values):
        return mail_text(language, key, **values)

    # A password-protected document's title may itself be confidential:
    # the signing page hides it until unlocked, so the mail does too.
    if password_required:
        subject = text("link_subject_private", sender=sender_name or "")
    else:
        subject = text("link_subject", title=title)
    if reminder:
        subject = text("reminder_subject_prefix") + subject

    greeting = text("greeting", name=signer_name or "")
    paragraphs = [
        text(
            ("link_reminder_body_private" if reminder else "link_body_private")
            if password_required
            else ("link_reminder_body" if reminder else "link_body"),
            sender=sender_name or "", title=title,
        ),
        text("link_steps"),
    ]
    if password_required:
        paragraphs.append(text("link_password_note", sender=sender_name or ""))
    paragraphs.append(text("link_private"))

    # Signers are not our users: tell them who processes their data and
    # where the privacy policy is (GDPR art. 14). Same site as the link.
    privacy_url = sign_link.split("/sign/")[0] + "/privacy"
    privacy_note = text("privacy_note", sender=sender_name or "", url=privacy_url)

    button_label = text("link_button")

    payload = {
        "sender": {"name": SENDER_NAME, "email": SENDER_EMAIL},
        "to": [{"email": signer_email}],
        "subject": subject,
        "textContent": "\n\n".join(
            [greeting, *paragraphs, f"{button_label}: {sign_link}", text("regards"), privacy_note]
        ),
        "htmlContent": _html_mail(
            [greeting, *paragraphs],
            regards_html=text("regards_html"),
            button=(button_label, sign_link),
            footer=privacy_note,
        ),
    }

    response = requests.post(
        BREVO_API_URL,
        headers={"api-key": BREVO_API_KEY, "Content-Type": "application/json"},
        json=payload,
        timeout=30,
    )
    response.raise_for_status()
    print(f"Signing link sent to {signer_email}", flush=True)
    return subject


# --------------------------------------------------
# MITID / SIGNITS SIGNING LINK
# --------------------------------------------------

def send_mitid_invitation(signer_email, signer_name, title, sign_url, language="en"):
    """Mail the signer the Signits link where they sign with MitID."""
    import html

    if not BREVO_API_KEY:
        raise RuntimeError("BREVO_API_KEY is not set.")

    safe_name = html.escape(signer_name or "")
    safe_title = html.escape(title or "")
    safe_url = html.escape(sign_url, quote=True)

    def text(key, **values):
        return mail_text(language, key, **values)

    payload = {
        "sender": {"name": SENDER_NAME, "email": SENDER_EMAIL},
        "to": [{"email": signer_email}],
        "subject": text("mitid_subject", title=title),
        "textContent": (
            f"{text('greeting', name=signer_name or '')}\n\n"
            f"{text('mitid_thanks', title=title)}\n\n"
            f"{text('mitid_confirm')}\n"
            f"{sign_url}\n\n"
            f"{text('mitid_same_link')}\n\n"
            f"{text('regards')}"
        ),
        "htmlContent": (
            f"<p>{text('greeting', name=safe_name)}</p>"
            f"<p>{text('mitid_thanks_html', title=safe_title)}</p>"
            f"<p>{text('mitid_confirm')}</p>"
            f'<p><a href="{safe_url}">{text("mitid_link")}</a></p>'
            f"<p>{text('mitid_same_link')}</p>"
            f"<p>{text('regards_html')}</p>"
        ),
    }

    response = requests.post(
        BREVO_API_URL,
        headers={"api-key": BREVO_API_KEY, "Content-Type": "application/json"},
        json=payload,
        timeout=30,
    )
    response.raise_for_status()
    print(f"MitID invitation sent to {signer_email}", flush=True)


# --------------------------------------------------
# GUEST CONTRACT ACCESS LINK
# --------------------------------------------------

def send_contract_access_link(recipient_email, recipient_name, title, link, language="en"):
    """Mail a sender without an account the link to follow their contract."""

    import html

    if not BREVO_API_KEY:
        raise RuntimeError("BREVO_API_KEY is not set.")

    safe_name = html.escape(recipient_name or "")
    safe_title = html.escape(title or "")
    safe_link = html.escape(link, quote=True)

    def text(key, **values):
        return mail_text(language, key, **values)

    payload = {
        "sender": {"name": SENDER_NAME, "email": SENDER_EMAIL},
        "to": [{"email": recipient_email}],
        "subject": text("access_subject", title=title),
        "textContent": (
            f"{text('greeting', name=recipient_name or '')}\n\n"
            f"{text('access_sent', title=title)}\n\n"
            f"{text('access_follow')}\n"
            f"{link}\n\n"
            f"{text('access_private')}\n\n"
            f"{text('regards')}"
        ),
        "htmlContent": (
            f"<p>{text('greeting', name=safe_name)}</p>"
            f"<p>{text('access_sent_html', title=safe_title)}</p>"
            f"<p>{text('access_follow')}</p>"
            f'<p><a href="{safe_link}">{text("access_link")}</a></p>'
            f"<p>{text('access_private')}</p>"
            f"<p>{text('regards_html')}</p>"
        ),
    }

    response = requests.post(
        BREVO_API_URL,
        headers={"api-key": BREVO_API_KEY, "Content-Type": "application/json"},
        json=payload,
        timeout=30,
    )
    response.raise_for_status()

    print(f"Contract access link sent to {recipient_email}", flush=True)


# --------------------------------------------------
# FIND PDF ATTACHMENTS
# --------------------------------------------------

def find_pdf_parts(parts):

    pdf_parts = []

    for part in parts:

        filename = part.get("filename", "")
        mime_type = part.get("mimeType", "")

        if (
            filename.lower().endswith(".pdf")
            or mime_type == "application/pdf"
        ):
            pdf_parts.append(part)

        nested_parts = part.get("parts", [])

        if nested_parts:
            pdf_parts.extend(
                find_pdf_parts(nested_parts)
            )

    return pdf_parts


# --------------------------------------------------
# DOWNLOAD GMAIL ATTACHMENT
# --------------------------------------------------

def download_pdf_attachment(
    service,
    message_id,
    attachment_part,
):
    """
    PDF bytes of a Gmail attachment, or None if it is not a PDF. Nothing is
    written to disk: the caller stores accepted replies encrypted in the DB.
    """

    body = attachment_part.get("body", {})

    attachment_id = body.get("attachmentId")

    if attachment_id:

        attachment = service.users().messages().attachments().get(
            userId="me",
            messageId=message_id,
            id=attachment_id
        ).execute()

        data = attachment.get("data")

    else:
        data = body.get("data")

    if not data:
        return None

    pdf_bytes = base64.urlsafe_b64decode(
        data + "=" * (-len(data) % 4)
    )

    if not pdf_bytes.startswith(b"%PDF-"):
        return None

    return pdf_bytes


# --------------------------------------------------
# CHECK GMAIL ONCE
# --------------------------------------------------

def check_for_signed_pdf(
    signer_email,
    reference,
    retries=0
):
    """
    Check Gmail for a signed PDF attachment from the signer.
    Args:
        signer_email (str): The email address of the signer.
        reference (str): The reference to look for in the subject.
        retries (int): The number of retries (e.g., 0 for the first PDF, 1 for the second, etc.).
    Returns:
        tuple: (pdf_bytes, message_id) if the required number of PDFs is found, otherwise (None, None).
    """
    service = get_gmail_service()

    query = (
        f"from:{signer_email} "
        f"to:{GOOGLE_ACCOUNT_EMAIL} "
        f"subject:{reference} "
        "has:attachment filename:pdf"
    )

    results = service.users().messages().list(
        userId="me",
        q=query,
        maxResults=20
    ).execute()

    messages = results.get("messages", [])

    # Collect every valid reply (one entry per email, not per attachment).
    # Gmail returns newest first, so we sort by internalDate afterwards.
    valid_replies = []  # (internal_date, message_id, pdf_parts)

    for item in messages:
        message_id = item["id"]

        message = service.users().messages().get(
            userId="me",
            id=message_id,
            format="full"
        ).execute()

        # Verify sender using the actual message headers.
        headers = message.get("payload", {}).get("headers", [])

        header_map = {
            h["name"].lower(): h["value"]
            for h in headers
        }

        actual_sender = parseaddr(
            header_map.get("from", "")
        )[1].lower()

        if actual_sender != signer_email.lower():
            continue

        # Also verify that the reference appears in the subject.
        actual_subject = header_map.get("subject", "")

        if reference.lower() not in actual_subject.lower():
            continue

        payload = message.get("payload", {})
        parts = payload.get("parts", []) or [payload]

        pdf_parts = find_pdf_parts(parts)

        if pdf_parts:
            valid_replies.append(
                (int(message.get("internalDate", 0)), message_id, pdf_parts)
            )

    # retries = how many replies were already rejected. We need at least
    # one reply beyond those before there is something new to check.
    if len(valid_replies) <= retries:
        print(
            f"No new PDF for {reference} (retries={retries}, "
            f"replies found={len(valid_replies)})",
            flush=True
        )
        return None, None

    # Use the newest reply (oldest -> newest after sorting).
    valid_replies.sort(key=lambda r: r[0])
    _, message_id, pdf_parts = valid_replies[-1]

    for pdf_part in pdf_parts:
        pdf_bytes = download_pdf_attachment(
            service,
            message_id,
            pdf_part,
        )

        if pdf_bytes:
            print(
                f"Signed PDF received for {reference} "
                f"(reply {len(valid_replies)}, retries={retries})",
                flush=True
            )
            return pdf_bytes, message_id

    return None, None

def get_message_received_at(message_id):
    """When Gmail received a message (its internalDate), as an aware datetime."""
    from datetime import datetime, timezone

    if not message_id:
        return None

    message = get_gmail_service().users().messages().get(
        userId="me",
        id=message_id,
        format="minimal",
    ).execute()

    internal_date = message.get("internalDate")
    if not internal_date:
        return None

    return datetime.fromtimestamp(int(internal_date) / 1000, tz=timezone.utc)



# --------------------------------------------------
# HTML MAIL HELPER
# --------------------------------------------------

def _html_mail(paragraphs, regards_html="", button=None, footer=""):
    """
    Simple, mobile-friendly HTML mail: one column, readable font size and an
    optional full-width button. `paragraphs` are plain text (escaped here);
    button = (label, url).
    """
    import html

    blocks = "".join(
        f'<p style="margin:0 0 14px;">{html.escape(p).replace(chr(10), "<br>")}</p>'
        for p in paragraphs if p
    )

    if button:
        label, url = button
        blocks += (
            '<p style="margin:22px 0;">'
            f'<a href="{html.escape(url, quote=True)}" '
            'style="display:inline-block;padding:12px 22px;border-radius:8px;'
            'background:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;">'
            f"{html.escape(label)}</a></p>"
        )

    if regards_html:
        blocks += f'<p style="margin:18px 0 0;">{regards_html}</p>'

    if footer:
        blocks += (
            '<p style="margin:26px 0 0;font-size:12px;line-height:1.5;color:#64748b;">'
            f"{html.escape(footer)}</p>"
        )

    return (
        '<div style="max-width:560px;margin:0 auto;padding:8px 4px;'
        "font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;"
        'font-size:16px;line-height:1.55;color:#1e293b;">'
        f"{blocks}</div>"
    )


# --------------------------------------------------
# PASSWORD RESET
# --------------------------------------------------

def send_password_reset(recipient_email, recipient_name, reset_url, language="en"):
    """Mail a one-time "choose a new password" link (routes/auth_routes.py)."""
    if not BREVO_API_KEY:
        raise RuntimeError("BREVO_API_KEY is not set.")

    def text(key, **values):
        return mail_text(language, key, **values)

    greeting = text("greeting", name=recipient_name or "")
    paragraphs = [greeting, text("reset_body")]
    button_label = text("reset_button")
    payload = {
        "sender": {"name": SENDER_NAME, "email": SENDER_EMAIL},
        "to": [{"email": recipient_email}],
        "subject": text("reset_subject"),
        "textContent": "\n\n".join(
            [greeting, text("reset_body"), f"{button_label}: {reset_url}", text("reset_ignore"), text("regards")]
        ),
        "htmlContent": _html_mail(
            paragraphs,
            regards_html=text("regards_html"),
            button=(button_label, reset_url),
            footer=text("reset_ignore"),
        ),
    }
    response = requests.post(
        BREVO_API_URL,
        headers={"api-key": BREVO_API_KEY, "Content-Type": "application/json"},
        json=payload,
        timeout=30,
    )
    response.raise_for_status()


# --------------------------------------------------
# NOTIFICATIONS TO THE SENDER
# --------------------------------------------------

def send_sender_notification(recipient_email, recipient_name, subject, paragraphs,
                             button=None, language="en"):
    """Mail the contract's sender (signing completed / declined)."""
    if not BREVO_API_KEY:
        raise RuntimeError("BREVO_API_KEY is not set.")

    greeting = mail_text(language, "greeting", name=recipient_name or "")
    regards = mail_text(language, "regards")

    text_parts = [greeting, *paragraphs]
    if button:
        text_parts.append(f"{button[0]}: {button[1]}")
    text_parts.append(regards)

    payload = {
        "sender": {"name": SENDER_NAME, "email": SENDER_EMAIL},
        "to": [{"email": recipient_email}],
        "subject": subject,
        "textContent": "\n\n".join(text_parts),
        "htmlContent": _html_mail(
            [greeting, *paragraphs],
            regards_html=mail_text(language, "regards_html"),
            button=button,
        ),
    }

    response = requests.post(
        BREVO_API_URL,
        headers={"api-key": BREVO_API_KEY, "Content-Type": "application/json"},
        json=payload,
        timeout=30,
    )
    response.raise_for_status()
    print(f"Sender notification sent to {recipient_email}: {subject}", flush=True)
