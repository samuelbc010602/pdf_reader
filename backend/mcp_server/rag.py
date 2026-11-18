import io
from pypdf import PdfReader, PdfWriter


def rag(pdf_bytes: bytes, prompt: str) -> bytes:
  """Lightweight browser-compatible PDF filter (RAG pre-processor).

  Extracts pages from a PDF bytes object that match keywords or relevance
  criteria from the prompt, and returns a new filtered PDF as bytes.
  """
  print("start of rag")
  # Load PDF from bytes
  reader = PdfReader(io.BytesIO(pdf_bytes))
  writer = PdfWriter()

  # Clean and tokenize the prompt into keywords (ignoring tiny words)
  prompt_tokens = {
      word.lower().strip(".,!?()[]{}'\"")
      for word in prompt.split()
      if len(word) > 2
  }

  relevant_pages_found = False

  for idx, page in enumerate(reader.pages):
    page_text = page.extract_text() or ""
    page_text_lower = page_text.lower()

    # Calculate token overlap score between prompt and page content
    match_count = sum(1 for token in prompt_tokens if token in page_text_lower)

    # Heuristic: Keep the page if it matches prompt keywords,
    # or keep page 0 by default (often contains crucial metadata/titles/headers).
    if match_count > 0 or idx == 0:
      writer.add_page(page)
      relevant_pages_found = True

  # Fallback: If no pages matched keywords, return the full PDF to prevent empty output
  if not relevant_pages_found:
    for page in reader.pages:
      writer.add_page(page)

  # Output filtered PDF as bytes
  output_stream = io.BytesIO()
  writer.write(output_stream)
  output_stream.seek(0)
  print("end of rag returning")
  return output_stream.read()