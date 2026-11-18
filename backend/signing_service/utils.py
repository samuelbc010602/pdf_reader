from datetime import datetime,timezone
from pypdf import PdfReader

def conv_bool(x):
    return str(x).lower() == "true"

def utc_now():
    return datetime.now(timezone.utc)

def check_empty_pdf(original_pdf, received_pdf):
  """Checks if received_pdf is not empty and contains changes

  compared to original_pdf.

  Returns True if received_pdf has content and differs from original_pdf,
  otherwise False.
  """
  try:
    # 1. Check if received_pdf is empty or unreadable
    reader_received = PdfReader(received_pdf)
    if not reader_received.pages:
      return False

    # Extract text from received_pdf
    received_text = ""
    for page in reader_received.pages:
      text = page.extract_text()
      if text:
        received_text += text

    # If the received PDF has no extractable text, consider it empty
    if not received_text.strip():
      return False

    # 2. Extract text from original_pdf
    reader_original = PdfReader(original_pdf)
    original_text = ""
    for page in reader_original.pages:
      text = page.extract_text()
      if text:
        original_text += text

    # 3. Return True if received_pdf contains changes (text is different)
    return received_text.strip() != original_text.strip()

  except Exception:
    # Return False if files are missing, corrupted, or cannot be read
    return False