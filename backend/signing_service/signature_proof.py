"""
Signits signature proofs ("Signeringsbevis").

Signits appends one or more proof pages to every signed PDF. For contracts
with several signers (waitForPdfApproval) each signer is a separate Signits
contract, so every signer's PDF ends with their own proof page.

- split_signed_pdf_*: separate the document pages from the trailing proof
  page(s), so only the document is passed on to the next signer.
- build_combined_proof: one certificate (one or more pages) listing every
  signer's proof, built from the text of the individual proof pages.
- merge_pdfs: concatenate PDFs.

The Signits API has no endpoint for proof data, so the proof pages are
recognised by their heading text.
"""

import io
from datetime import datetime
from pathlib import Path
from xml.sax.saxutils import escape

from pypdf import PdfReader, PdfWriter
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    KeepTogether,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

# Headings that start a Signits proof page.
PROOF_MARKERS = ("signeringsbevis", "signing certificate", "certificate of signing")

# Generic lines left out of the combined proof (repeated per signer).
_SKIP_PREFIXES = (
    "signeringsbevis",
    "dette bevis dokumenterer",
    "underskrivere og revisionsspor",
    "dokumentintegritet",
)
_LEGAL_PREFIX = "en mitid-underskrift"


# --------------------------------------------------
# Splitting
# --------------------------------------------------

def _page_text(page):
    try:
        return page.extract_text() or ""
    except Exception:
        return ""


def _first_proof_page(reader):
    """Index of the first trailing proof page, or None if there is none."""
    pages = reader.pages
    first = None

    # Walk backwards over the trailing pages that belong to the proof.
    for index in range(len(pages) - 1, 0, -1):  # never treat page 0 as proof
        text = _page_text(pages[index]).strip().lower()

        if text.startswith(PROOF_MARKERS) or any(m in text[:200] for m in PROOF_MARKERS):
            first = index
        elif first is not None:
            break
        else:
            # The last page is not a proof page: nothing to split.
            return None

    return first


def _write(reader, indices):
    writer = PdfWriter()
    for index in indices:
        writer.add_page(reader.pages[index])
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


def split_signed_pdf_bytes(pdf_bytes):
    """
    Return (document_bytes, proof_bytes). proof_bytes is None when no
    proof page was found (the input is returned unchanged).
    """
    reader = PdfReader(io.BytesIO(pdf_bytes))
    first = _first_proof_page(reader)

    if first is None:
        return pdf_bytes, None

    count = len(reader.pages)
    return _write(reader, range(first)), _write(reader, range(first, count))


def split_signed_pdf_file(path):
    """
    Split a signed PDF on disk into <name>_document.pdf and <name>_proof.pdf
    (next to the original). Returns (document_path, proof_path or None).
    """
    path = Path(path)
    document, proof = split_signed_pdf_bytes(path.read_bytes())

    if proof is None:
        return str(path), None

    document_path = path.with_name(f"{path.stem}_document.pdf")
    proof_path = path.with_name(f"{path.stem}_proof.pdf")
    document_path.write_bytes(document)
    proof_path.write_bytes(proof)

    return str(document_path), str(proof_path)


def merge_pdfs(pdfs):
    """Concatenate PDFs given as bytes (None entries are ignored)."""
    writer = PdfWriter()
    for pdf_bytes in pdfs:
        if pdf_bytes:
            writer.append(io.BytesIO(pdf_bytes))
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


# --------------------------------------------------
# Combined proof
# --------------------------------------------------

def _proof_lines(proof_bytes):
    """Meaningful text lines of one signer's proof page(s) + legal note."""
    reader = PdfReader(io.BytesIO(proof_bytes))
    lines, legal = [], []

    for page in reader.pages:
        for raw in _page_text(page).splitlines():
            line = " ".join(raw.split())
            low = line.lower()
            if not line or low.startswith(_SKIP_PREFIXES):
                continue
            if low.startswith(_LEGAL_PREFIX) or low.startswith("genereret"):
                legal.append(line)
                continue
            lines.append(line)

    return lines, legal


def build_combined_proof(entries, title="Kontrakt"):
    """
    entries: [{"label": "Underskriver 1 – Navn", "proof": proof_bytes}, ...]
    Returns PDF bytes with all proofs, one block per signer, flowing onto
    extra pages when there are many signers.
    """
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title=f"Signeringsbevis – {title}",
    )

    header = ParagraphStyle("header", fontName="Helvetica-Bold", fontSize=17, textColor=colors.white, leading=21)
    header_right = ParagraphStyle("hr", fontName="Helvetica", fontSize=9, textColor=colors.white, alignment=2)
    meta = ParagraphStyle("meta", fontName="Helvetica", fontSize=9.5, leading=13, textColor=colors.HexColor("#333333"))
    heading = ParagraphStyle("h", fontName="Helvetica-Bold", fontSize=10.5, leading=14, spaceAfter=2)
    body = ParagraphStyle("b", fontName="Helvetica", fontSize=8.5, leading=11.2, textColor=colors.HexColor("#222222"))
    mono = ParagraphStyle("m", parent=body, fontName="Courier", fontSize=7.5, leading=10)
    small = ParagraphStyle("s", parent=body, fontSize=7.5, textColor=colors.HexColor("#777777"))

    story = []

    banner = Table(
        [[Paragraph("Signeringsbevis", header),
          Paragraph("Samlet for alle underskrivere", header_right)]],
        colWidths=[doc.width * 0.55, doc.width * 0.45],
    )
    banner.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#e10600")),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 10),
        ("RIGHTPADDING", (0, 0), (-1, -1), 10),
        ("TOPPADDING", (0, 0), (-1, -1), 9),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 9),
    ]))
    story += [banner, Spacer(1, 8)]

    story.append(Paragraph(
        f"Kontrakt: <b>{escape(title or '')}</b><br/>"
        f"Antal underskrivere: {len(entries)}<br/>"
        f"Samlet: {datetime.now().strftime('%d-%m-%Y %H:%M')}<br/>"
        "Dette dokument samler de individuelle signeringsbeviser fra SIGNITS. "
        "Ved sekventiel underskrift ændres dokumentets SHA-256 efter hver "
        "underskriver, da hver underskriver underskriver den forrige version.",
        meta,
    ))
    story.append(Spacer(1, 8))

    legal_lines = []

    for entry in entries:
        lines, legal = _proof_lines(entry["proof"])
        for line in legal:
            if line not in legal_lines and not line.lower().startswith("genereret"):
                legal_lines.append(line)

        block = [Paragraph(escape(entry["label"]), heading)]
        for line in lines:
            looks_like_hash = len(line) >= 40 and all(c in "0123456789abcdef" for c in line.lower())
            block.append(Paragraph(escape(line), mono if looks_like_hash else body))

        table = Table([[block]], colWidths=[doc.width])
        table.setStyle(TableStyle([
            ("BOX", (0, 0), (-1, -1), 0.6, colors.HexColor("#dddddd")),
            ("LINEBEFORE", (0, 0), (0, -1), 2.5, colors.HexColor("#e10600")),
            ("LEFTPADDING", (0, 0), (-1, -1), 9),
            ("RIGHTPADDING", (0, 0), (-1, -1), 9),
            ("TOPPADDING", (0, 0), (-1, -1), 7),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
        ]))
        story += [KeepTogether([table]), Spacer(1, 7)]

    for line in legal_lines:
        story.append(Paragraph(escape(line), small))

    doc.build(story)
    return buffer.getvalue()
