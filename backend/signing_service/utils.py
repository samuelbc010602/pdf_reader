from datetime import datetime,timezone
import io
import re
from difflib import SequenceMatcher
from pathlib import Path
from pypdf import PdfReader

def conv_bool(x):
    return str(x).lower() == "true"

def utc_now():
    return datetime.now(timezone.utc)

# Signer statuses from which the dashboard may re-send the signing mail /
# the MitID (Signits) step. Used by the resend route and Celery task.
RESEND_MAIL_FROM = ("awaiting_email", "declined", "failed")
RESEND_EID_FROM = ("awaiting_eid_approval", "declined", "failed")

# --------------------------------------------------
# SANITY CHECK OF RECEIVED PDFS
# --------------------------------------------------

# Share of the original document's words that must still be present
# (in order) in the received PDF for it to count as the same document.
MIN_TEXT_CONTAINMENT = 0.80

# Reason codes returned by validate_received_pdf. The explanation shown to
# the signer (in the contract's language) lives in mail_i18n.py.
RETRY_REASONS = (
    "unreadable",
    "encrypted",
    "no_pages",
    "empty",
    "page_count_mismatch",
    "different_document",
    "unchanged",
)


def _pdf_bytes(source):
  """PDF bytes from bytes, a document reference ("doc:<id>") or a path."""
  if isinstance(source, (bytes, bytearray)):
    return bytes(source)
  from document_store import is_document_ref, load_pdf
  if is_document_ref(source):
    return load_pdf(source)
  return Path(source).read_bytes()


def _open_pdf(data):
  """Opens PDF bytes, decrypting with an empty password if needed.

  Returns (reader, reason_code). reader is None when the file can't be used.
  """
  try:
    if not data[:1024].lstrip().startswith(b"%PDF-"):
      return None, "unreadable"
    reader = PdfReader(io.BytesIO(data))
    if reader.is_encrypted:
      try:
        if not reader.decrypt(""):
          return None, "encrypted"
      except Exception:
        return None, "encrypted"
    _ = len(reader.pages)  # forces the page tree to be parsed
    return reader, None
  except Exception:
    return None, "unreadable"


def _page_tokens(page):
  try:
    text = page.extract_text() or ""
  except Exception:
    text = ""
  return re.findall(r"\w+", text.lower())


def _annotation_count(page):
  try:
    annots = page.get("/Annots")
    return len(annots.get_object()) if annots is not None else 0
  except Exception:
    return 0


def _image_count(page):
  try:
    return len(page.images)
  except Exception:
    return 0


def _form_values(reader):
  try:
    fields = reader.get_fields() or {}
  except Exception:
    return {}
  return {
      name: str(field.get("/V")) for name, field in fields.items()
      if field.get("/V") not in (None, "", "/Off")
  }


def _containment(original_tokens, received_tokens):
  """Fraction of original tokens found, in order, in the received tokens."""
  if not original_tokens:
    return 1.0
  matcher = SequenceMatcher(None, original_tokens, received_tokens,
                            autojunk=False)
  matched = sum(block.size for block in matcher.get_matching_blocks())
  return matched / len(original_tokens)


def validate_received_pdf(original_pdf, received_pdf):
  """Sanity checks a PDF received from a signer against the one we sent.

  The received PDF must be:
    * a readable, non-encrypted PDF with at least one page
    * not empty (has text, if the original had text)
    * the same document: same page count, and each page still contains
      most of the original page's text in the same order
    * changed in some way: added text, filled form fields, new
      annotations (e.g. drawn signatures) or new images

  original_pdf / received_pdf: PDF bytes, a document reference or a path.

  Returns (ok, reason_code). reason_code is None when ok, otherwise a key
  of RETRY_REASONS.
  """
  try:
    received_bytes = _pdf_bytes(received_pdf)
  except Exception:
    return False, "unreadable"
  received, reason = _open_pdf(received_bytes)
  if received is None:
    return False, reason

  try:
    original_bytes = _pdf_bytes(original_pdf)
  except Exception:
    original_bytes = b""
  original, _ = _open_pdf(original_bytes)
  if original is None:
    # Can't compare against the original; fall back to the basic checks.
    if not received.pages:
      return False, "no_pages"
    return True, None

  if not received.pages:
    return False, "no_pages"

  if len(received.pages) != len(original.pages):
    return False, "page_count_mismatch"

  original_pages = [_page_tokens(p) for p in original.pages]
  received_pages = [_page_tokens(p) for p in received.pages]
  original_has_text = any(original_pages)

  if original_has_text and not any(received_pages):
    return False, "empty"

  # Same document? Compare page by page, weighted by the amount of text.
  if original_has_text:
    total = sum(len(t) for t in original_pages)
    matched = sum(
        _containment(o, r) * len(o)
        for o, r in zip(original_pages, received_pages)
    )
    if matched / total < MIN_TEXT_CONTAINMENT:
      return False, "different_document"

  # Has anything been added?
  if original_bytes == received_bytes:
    return False, "unchanged"

  text_changed = original_pages != received_pages
  forms_changed = _form_values(received) != _form_values(original)
  annotations_added = any(
      _annotation_count(r) > _annotation_count(o)
      for o, r in zip(original.pages, received.pages)
  )
  images_added = any(
      _image_count(r) > _image_count(o)
      for o, r in zip(original.pages, received.pages)
  )
  if not (text_changed or forms_changed or annotations_added or images_added):
    return False, "unchanged"

  return True, None


def check_empty_pdf(original_pdf, received_pdf):
  """Backwards compatible wrapper: True if the received PDF passes."""
  try:
    ok, _ = validate_received_pdf(original_pdf, received_pdf)
    return ok
  except Exception:
    return False
