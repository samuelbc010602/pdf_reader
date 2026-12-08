import os
import re
import base64
from pathlib import Path
from email.utils import parseaddr

import requests

from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build

from config import *
from document_store import load_pdf

def read_pdf(pdf_ref):
    """PDF bytes from a document reference ("doc:<id>") or a legacy path."""
    return load_pdf(pdf_ref)


def safe_filename(value):

    return re.sub(
        r"[^a-zA-Z0-9._-]",
        "_",
        str(value)
    )
    

def usable_redirect_url(url):
    """Only public https URLs can be given to Signits as redirect_url."""
    from urllib.parse import urlparse

    if not url:
        return False
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    return (
        parsed.scheme == "https"
        and host not in ("localhost", "127.0.0.1", "::1")
        and not host.endswith(".local")
    )


def send_to_signits(
    sign_method,
    signer_name,
    signer_mail,
    pdf_path,
    title,
    send_email=True,
    return_signers=False,
    redirect_url=None,
):
    """
    Create a Signits contract. With send_email=False Signits does not mail
    the signers (we send the sign_url ourselves). With return_signers=True
    returns (contract_id, signers) where signers include "sign_url".
    redirect_url: where Signits sends the signer after MitID (our own page
    instead of Signits' end page).
    """

    if not SIGNITS_API_KEY:
        raise RuntimeError("SIGNITS_API_KEY is not set.")

    pdf_bytes = read_pdf(pdf_path)

    url = f"{SIGNITS_BASE_URL}/api/v1/contracts"

    headers = {
        "Authorization": f"Bearer {SIGNITS_API_KEY}",
        "Content-Type": "application/json"
    }
    payload = {

        "title": f"Dokument til MitID-signering [{title}]",

        "pdf_base64": base64.b64encode(
            pdf_bytes
        ).decode("utf-8"),

        "sign_method": sign_method,

        "send_email": bool(send_email),

        "signers": (
            [
                {"name": name, "email": email, "order": idx + 1}
                for idx, (name, email) in enumerate(zip(signer_name, signer_mail))
            ]
            if isinstance(signer_name, list) and isinstance(signer_mail, list)
            else [
                {
                    "name": signer_name,
                    "email": signer_mail,
                    "order": 1
                }
            ]
        )
    }

    if usable_redirect_url(redirect_url):
        payload["redirect_url"] = redirect_url
    elif redirect_url:
        # Signits rejects the whole contract (422) for a local http URL.
        print(f"Not sending redirect_url to SIGNITS (not public https): {redirect_url}", flush=True)

    print(
        "sending contract to signits:",
        {k: v for k, v in payload.items() if k != "pdf_base64"},
        flush=True,
    )

    response = requests.post(
        url,
        headers=headers,
        json=payload,
        timeout=60
    )

    if not response.ok:
        raise RuntimeError(
            f"SIGNITS contract creation failed: HTTP {response.status_code}: {response.text[:500]}"
        )

    result = response.json()

    if not result.get("ok"):
        raise RuntimeError(
            f"SIGNITS contract creation failed: {result}"
        )

    signits_contract_id = result["contract"]["id"]

    print(
        f"SIGNITS contract created: {signits_contract_id}",
        flush=True
    )

    if return_signers:
        return str(signits_contract_id), result["contract"].get("signers", [])

    return str(signits_contract_id)


def resend_signits_invitation(signits_contract_id):
    """Ask Signits to (re)send the signing email to everyone who has not signed."""
    if not SIGNITS_API_KEY:
        raise RuntimeError("SIGNITS_API_KEY is not set.")

    response = requests.post(
        f"{SIGNITS_BASE_URL}/api/v1/contracts/{signits_contract_id}/send",
        headers={
            "Authorization": f"Bearer {SIGNITS_API_KEY}",
            "Content-Type": "application/json",
        },
        json={},
        timeout=30,
    )
    response.raise_for_status()
    return response.json()


def find_sign_url(signers, signer_mail):
    """sign_url for signer_mail in a Signits signer list (or the only signer)."""
    signers = signers or []
    for signer in signers:
        if str(signer.get("email", "")).lower() == str(signer_mail).lower():
            return signer.get("sign_url")
    return signers[0].get("sign_url") if len(signers) == 1 else None


def check_signits_status(signits_contract_id):

    if not SIGNITS_API_KEY:
        raise RuntimeError("SIGNITS_API_KEY is not set.")

    url = (
        f"{SIGNITS_BASE_URL}/api/v1/contracts/"
        f"{signits_contract_id}"
    )

    response = requests.get(
        url,
        headers={
            "Authorization": f"Bearer {SIGNITS_API_KEY}"
        },
        timeout=30
    )

    response.raise_for_status()

    result = response.json()
    return result["contract"]


def download_signits_pdf(contract_id):
    """
    Signed PDF bytes from SIGNITS (document + signature proof pages).
    Not saved: SIGNITS archives the signed contract and we fetch it on demand.
    """

    if not SIGNITS_API_KEY:
        raise RuntimeError("SIGNITS_API_KEY is not set.")

    url = (
        f"{SIGNITS_BASE_URL}/api/v1/contracts/"
        f"{contract_id}/pdf"
    )

    response = requests.get(
        url,
        headers={
            "Authorization": f"Bearer {SIGNITS_API_KEY}"
        },
        timeout=60
    )

    response.raise_for_status()

    pdf_bytes = response.content

    if not pdf_bytes.startswith(b"%PDF-"):
        raise ValueError(
            "SIGNITS did not return a valid PDF."
        )

    print(
        f"eID-signed PDF downloaded from SIGNITS contract {contract_id}",
        flush=True
    )

    return pdf_bytes

# Signits returns naive local timestamps ("2026-11-18 17:45:07").
SIGNITS_TIMEZONE = "Europe/Copenhagen"


def parse_signits_time(value):
    """Parse a Signits timestamp into an aware datetime (None if missing)."""
    from datetime import datetime
    from zoneinfo import ZoneInfo

    if not value:
        return None

    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None

    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=ZoneInfo(SIGNITS_TIMEZONE))

    return parsed


def signits_signer_signed_at(signits_contract, signer_mail=None):
    """
    When the signer approved with MitID, from a check_signits_status() result.
    Matches on email; with a single signer, uses that one.
    """
    signers = signits_contract.get("signers") or []

    match = None
    if signer_mail:
        match = next(
            (s for s in signers
             if str(s.get("email", "")).lower() == signer_mail.lower()),
            None,
        )
    if match is None and len(signers) == 1:
        match = signers[0]

    return parse_signits_time(match.get("signed_at")) if match else None
