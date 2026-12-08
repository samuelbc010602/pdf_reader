"""
Personal signing links: <app>/sign/<token>.

The token is derived from the signer's random mail_reference (and the link
version) with an HMAC keyed by SECRET_KEY, so every mail to the same signer
(first mail, reminders, resends) carries the same link without storing the
token. Only its SHA-256 is stored (contract_signers.link_token_hash) to look
the signer up. Rotating SECRET_KEY invalidates all open links.

Expiry: a link is valid for SIGN_LINK_DAYS after the latest mail that
carried it (each reminder or resend extends it). A link that is sent again
after it has expired gets a new version: the signer receives a new link and
the old one stops working for good.
"""

import base64
import hashlib
import hmac
import os
from datetime import timedelta
from urllib.parse import quote

from config import SECRET_KEY
from database import update_signer
from signing_service.utils import utc_now

DEFAULT_APP_BASE_URL = "http://localhost:5177"
SIGN_LINK_DAYS = int(os.getenv("SIGN_LINK_DAYS", "14"))


def make_sign_token(mail_reference, version=0):
    # Version 0 keeps the original format, so links mailed before
    # versioning existed keep working until they expire.
    message = f"sign-link:{mail_reference}" if not version else f"sign-link:{mail_reference}:{version}"
    digest = hmac.new(SECRET_KEY.encode(), message.encode(), hashlib.sha256).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode()


def hash_sign_token(token):
    return hashlib.sha256(str(token).encode()).hexdigest()


def link_expired(signer):
    expires_at = signer.get("link_expires_at")
    return expires_at is not None and expires_at <= utc_now()


def ensure_sign_link(signer):
    """
    The signer's signing page URL, for a mail that is about to be sent.
    Stores the token hash and (re)starts the expiry period; an expired link
    is replaced by a new version.
    """
    version = int(signer.get("link_version") or 0)
    if link_expired(signer):
        version += 1

    token = make_sign_token(signer["mail_reference"], version)
    update_signer(
        signer["signer_id"],
        link_token_hash=hash_sign_token(token),
        link_version=version,
        link_expires_at=utc_now() + timedelta(days=SIGN_LINK_DAYS),
    )

    return f"{app_base_url(signer.get('app_base_url'))}/sign/{token}"


def app_base_url(contract_base_url=None):
    """The site's base URL for links (the contract's, else the configured one)."""
    return (
        contract_base_url
        or os.getenv("FRONTEND_BASE_URL")
        or DEFAULT_APP_BASE_URL
    ).rstrip("/")


def current_sign_url(signer):
    """The signer's current signing page URL, without touching expiry or version."""
    token = make_sign_token(signer["mail_reference"], int(signer.get("link_version") or 0))
    return f"{app_base_url(signer.get('app_base_url'))}/sign/{token}"


def mitid_return_url(signer):
    """Where Signits sends the signer after MitID: back to their signing page."""
    return f"{current_sign_url(signer)}?mitid=done"


def mitid_done_url(contract_base_url, language):
    """Return page after MitID for contracts sent straight to Signits (no signing page)."""
    return f"{app_base_url(contract_base_url)}/mitid-done?lang={quote(str(language or 'en'))}"


def extend_sign_link(signer_id):
    """Keep the link alive while the signer is mid-process (after submitting)."""
    update_signer(signer_id, link_expires_at=utc_now() + timedelta(days=SIGN_LINK_DAYS))
