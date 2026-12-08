"""
Signits signature proofs ("Signeringsbevis").

Signits appends one or more proof pages to every signed PDF. For contracts
with several signers (waitForPdfApproval) each signer is a separate Signits
contract, so every signer's PDF ends with their own proof page.

- split_signed_pdf_*: separate the document pages from the trailing proof
  page(s), so only the document is passed on to the next signer.
- build_combined_proof: one certificate (one or more pages) built from the
  text of the Signits proof pages, in the contract's language. Signits only
  writes Danish proofs, so its fixed labels and sentences are translated
  (PROOF_TEXTS); the data (names, times, IP, hashes, broker IDs) is kept as
  Signits wrote it. For other languages than Danish, Signits' original proof
  pages follow as an annex, as they are the authoritative record.
- build_contract_proof: picks Signits' own proof or the combined one.
- merge_pdfs: concatenate PDFs.

The Signits API has no endpoint for proof data, so the proof pages are
recognised by their heading text.
"""

import io
import re
from datetime import datetime
from zoneinfo import ZoneInfo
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
_GENERATED_PREFIX = "genereret"

# Signits writes its proofs in Danish.
SIGNITS_PROOF_LANGUAGE = "da"
PROOF_TIMEZONE = ZoneInfo("Europe/Copenhagen")

# Danish labels on the Signits proof ("<label>: value"), lower case.
# The PDF text sometimes spells æ/ø/å as ae/oe/aa; _fold handles that.
_LABEL_KEYS = (
    "sha-256 af det originale, uploadede dokument",
    "antal dokumentsider",
    "identitet (broker)",
    "verificeret navn",
    "underskrevet",
    "ip-adresse",
    "eid-metode",
    "reference",
    "dokument",
    "status",
)

PROOF_TEXTS = {
    "en": {
        "heading": "Signature proof",
        "subheading": "Combined for all signers",
        "contract": "Contract",
        "signer_count": "Number of signers",
        "generated": "Generated",
        "intro": (
            "This document combines the individual signature proofs from SIGNITS. "
            "With sequential signing, the document's SHA-256 changes after each "
            "signer, because each signer signs the previous version."
        ),
        "signer_label": "Signer {position} – {name} <{email}>",
        "signers_heading": "Signers and audit trail",
        "annex_note": (
            "Translated from SIGNITS' signature proof, which is in Danish. "
            "The original follows as an annex and is the authoritative record."
        ),
        "labels": {
            "sha-256 af det originale, uploadede dokument": "SHA-256 of the original uploaded document",
            "antal dokumentsider": "Number of document pages",
            "identitet (broker)": "Identity (broker)",
            "verificeret navn": "Verified name",
            "underskrevet": "Signed",
            "ip-adresse": "IP address",
            "eid-metode": "eID method",
            "reference": "Reference",
            "dokument": "Document",
            "status": "Status",
        },
        "statuses": {
            "underskrevet": "Signed",
            "afvist": "Declined",
            "afventer": "Pending",
            "annulleret": "Cancelled",
        },
        "phrases": {
            "Dokument til MitID-signering": "Document for MitID signing",
        },
        "legal": (
            "A MitID signature via an approved broker is an advanced electronic "
            "signature under the eIDAS Regulation and binding under Danish contract law."
        ),
        "generated_line": "Generated",
        "file_proof": "signature_proof",
        "file_with_proof": "with_signature_proof",
    },
    "da": {
        "heading": "Signeringsbevis",
        "subheading": "Samlet for alle underskrivere",
        "contract": "Kontrakt",
        "signer_count": "Antal underskrivere",
        "generated": "Samlet",
        "intro": (
            "Dette dokument samler de individuelle signeringsbeviser fra SIGNITS. "
            "Ved sekventiel underskrift ændres dokumentets SHA-256 efter hver "
            "underskriver, da hver underskriver underskriver den forrige version."
        ),
        "signer_label": "Underskriver {position} – {name} <{email}>",
        "signers_heading": "Underskrivere og revisionsspor",
        "annex_note": "",
        # Danish is Signits' own language: nothing is translated.
        "labels": {},
        "statuses": {},
        "phrases": {},
        "legal": None,
        "generated_line": None,
        "file_proof": "signeringsbevis",
        "file_with_proof": "med_signeringsbevis",
    },
    "sv": {
        "heading": "Signeringsbevis",
        "subheading": "Samlat för alla undertecknare",
        "contract": "Avtal",
        "signer_count": "Antal undertecknare",
        "generated": "Skapat",
        "intro": (
            "Detta dokument samlar de enskilda signeringsbevisen från SIGNITS. "
            "Vid sekventiell signering ändras dokumentets SHA-256 efter varje "
            "undertecknare, eftersom varje undertecknare signerar den föregående versionen."
        ),
        "signer_label": "Undertecknare {position} – {name} <{email}>",
        "signers_heading": "Undertecknare och verifieringskedja",
        "annex_note": (
            "Översatt från SIGNITS signeringsbevis, som är på danska. "
            "Originalet följer som bilaga och är det gällande underlaget."
        ),
        "labels": {
            "sha-256 af det originale, uploadede dokument": "SHA-256 för det ursprungliga uppladdade dokumentet",
            "antal dokumentsider": "Antal dokumentsidor",
            "identitet (broker)": "Identitet (broker)",
            "verificeret navn": "Verifierat namn",
            "underskrevet": "Signerat",
            "ip-adresse": "IP-adress",
            "eid-metode": "eID-metod",
            "reference": "Referens",
            "dokument": "Dokument",
            "status": "Status",
        },
        "statuses": {
            "underskrevet": "Signerat",
            "afvist": "Avvisat",
            "afventer": "Väntar",
            "annulleret": "Annullerat",
        },
        "phrases": {
            "Dokument til MitID-signering": "Dokument för MitID-signering",
        },
        "legal": (
            "En MitID-underskrift via godkänd broker är en avancerad elektronisk "
            "signatur enligt eIDAS-förordningen och bindande enligt dansk avtalsrätt."
        ),
        "generated_line": "Skapat",
        "file_proof": "signeringsbevis",
        "file_with_proof": "med_signeringsbevis",
    },
    "no": {
        "heading": "Signeringsbevis",
        "subheading": "Samlet for alle signatarer",
        "contract": "Kontrakt",
        "signer_count": "Antall signatarer",
        "generated": "Samlet",
        "intro": (
            "Dette dokumentet samler de individuelle signeringsbevisene fra SIGNITS. "
            "Ved sekvensiell signering endres dokumentets SHA-256 etter hver "
            "signatar, fordi hver signatar signerer den forrige versjonen."
        ),
        "signer_label": "Signatar {position} – {name} <{email}>",
        "signers_heading": "Signatarer og revisjonsspor",
        "annex_note": (
            "Oversatt fra SIGNITS' signeringsbevis, som er på dansk. "
            "Originalen følger som vedlegg og er det gjeldende dokumentet."
        ),
        "labels": {
            "sha-256 af det originale, uploadede dokument": "SHA-256 av det opprinnelige opplastede dokumentet",
            "antal dokumentsider": "Antall dokumentsider",
            "identitet (broker)": "Identitet (megler)",
            "verificeret navn": "Verifisert navn",
            "underskrevet": "Signert",
            "ip-adresse": "IP-adresse",
            "eid-metode": "eID-metode",
            "reference": "Referanse",
            "dokument": "Dokument",
            "status": "Status",
        },
        "statuses": {
            "underskrevet": "Signert",
            "afvist": "Avvist",
            "afventer": "Venter",
            "annulleret": "Kansellert",
        },
        "phrases": {
            "Dokument til MitID-signering": "Dokument for MitID-signering",
        },
        "legal": (
            "En MitID-signatur via godkjent megler er en avansert elektronisk "
            "signatur etter eIDAS-forordningen og bindende etter dansk avtalerett."
        ),
        "generated_line": "Generert",
        "file_proof": "signeringsbevis",
        "file_with_proof": "med_signeringsbevis",
    },
}


def normalize_proof_language(language):
    value = str(language or "").strip().lower()
    return value if value in PROOF_TEXTS else "en"


def proof_texts(language):
    return PROOF_TEXTS[normalize_proof_language(language)]


def _fold(text):
    """Lower case, æ/ø/å spelled out, for matching Signits' Danish text."""
    return text.lower().replace("æ", "ae").replace("ø", "oe").replace("å", "aa")


def _label_pattern(key):
    # Matches the label in both spellings (æ or ae ...), followed by ":".
    folded = re.escape(_fold(key))
    for plain, letter in (("ae", "æ"), ("oe", "ø"), ("aa", "å")):
        folded = folded.replace(plain, f"(?:{plain}|{letter})")
    return re.compile(rf"(?<![\w-]){folded}:", re.IGNORECASE)


_LABEL_PATTERNS = [(key, _label_pattern(key)) for key in _LABEL_KEYS]
_STATUS_VALUE = re.compile(r"^(\S+:\s*)(\S+)(.*)$")


def translate_proof_line(line, language):
    """
    One text line of a Signits proof in `language`. Known labels, status
    values and sentences are translated; values are kept as they are.
    """
    texts = proof_texts(language)
    if not texts["labels"]:
        return line

    folded = _fold(line)

    if folded.startswith(_LEGAL_PREFIX):
        return texts["legal"]

    if folded.startswith(_GENERATED_PREFIX):
        return texts["generated_line"] + line[len(_GENERATED_PREFIX):]

    is_status = folded.startswith("status:")

    for key, pattern in _LABEL_PATTERNS:
        line = pattern.sub(lambda _m, key=key: texts["labels"][key] + ":", line)

    if is_status:
        match = _STATUS_VALUE.match(line)
        if match:
            value = texts["statuses"].get(_fold(match.group(2)), match.group(2))
            line = match.group(1) + value + match.group(3)

    for danish, translated in texts["phrases"].items():
        line = line.replace(danish, translated)

    return line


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
            low = _fold(line)
            if not line or low.startswith(_SKIP_PREFIXES):
                continue
            if low.startswith(_LEGAL_PREFIX) or low.startswith(_GENERATED_PREFIX):
                legal.append(line)
                continue
            lines.append(line)

    return lines, legal


def _styles():
    return {
        "header": ParagraphStyle("header", fontName="Helvetica-Bold", fontSize=17, textColor=colors.white, leading=21),
        "header_right": ParagraphStyle("hr", fontName="Helvetica", fontSize=9, textColor=colors.white, alignment=2),
        "meta": ParagraphStyle("meta", fontName="Helvetica", fontSize=9.5, leading=13, textColor=colors.HexColor("#333333")),
        "heading": ParagraphStyle("h", fontName="Helvetica-Bold", fontSize=10.5, leading=14, spaceAfter=2),
        "body": ParagraphStyle("b", fontName="Helvetica", fontSize=8.5, leading=11.2, textColor=colors.HexColor("#222222")),
        "mono": ParagraphStyle("m", fontName="Courier", fontSize=7.5, leading=10, textColor=colors.HexColor("#222222")),
        "small": ParagraphStyle("s", fontName="Helvetica", fontSize=7.5, leading=10, textColor=colors.HexColor("#777777")),
    }


def _new_doc(buffer, title, texts):
    return SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title=f"{texts['heading']} – {title}",
    )


def _intro(doc, st, texts, title, count):
    banner = Table(
        [[Paragraph(escape(texts["heading"]), st["header"]),
          Paragraph(escape(texts["subheading"]), st["header_right"])]],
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
    meta = Paragraph(
        f"{escape(texts['contract'])}: <b>{escape(title or '')}</b><br/>"
        f"{escape(texts['signer_count'])}: {count}<br/>"
        f"{escape(texts['generated'])}: {datetime.now(PROOF_TIMEZONE).strftime('%d-%m-%Y %H:%M')}<br/>"
        f"{escape(texts['intro'])}",
        st["meta"],
    )
    return [banner, Spacer(1, 8), meta, Spacer(1, 8)]


def _signer_box(doc, block):
    table = Table([[block]], colWidths=[doc.width])
    table.setStyle(TableStyle([
        ("BOX", (0, 0), (-1, -1), 0.6, colors.HexColor("#dddddd")),
        ("LINEBEFORE", (0, 0), (0, -1), 2.5, colors.HexColor("#e10600")),
        ("LEFTPADDING", (0, 0), (-1, -1), 9),
        ("RIGHTPADDING", (0, 0), (-1, -1), 9),
        ("TOPPADDING", (0, 0), (-1, -1), 7),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
    ]))
    return [KeepTogether([table]), Spacer(1, 7)]


def signer_label(entry, language):
    return proof_texts(language)["signer_label"].format(
        position=entry.get("position") or "",
        name=entry.get("name") or "",
        email=entry.get("email") or "",
    )


def build_combined_proof(entries, title="Kontrakt", language=SIGNITS_PROOF_LANGUAGE, signer_count=None):
    """
    entries: [{"position", "name", "email", "proof": proof_bytes}, ...]
    (or a ready "label"). Returns PDF bytes with all proofs, one block per
    signer, built from the text of Signits' proof pages and translated into
    `language`, flowing onto extra pages when there are many signers.
    For other languages than Danish, Signits' original pages follow as an annex.
    """
    texts = proof_texts(language)
    translate = normalize_proof_language(language) != SIGNITS_PROOF_LANGUAGE

    buffer = io.BytesIO()
    doc = _new_doc(buffer, title, texts)
    st = _styles()

    count = signer_count if signer_count is not None else len(entries)
    story = _intro(doc, st, texts, title, count)
    legal_lines = []

    for entry in entries:
        lines, legal = _proof_lines(entry["proof"])
        for line in legal:
            if _fold(line).startswith(_GENERATED_PREFIX):
                continue
            line = translate_proof_line(line, language)
            if line not in legal_lines:
                legal_lines.append(line)

        label = entry.get("label") or signer_label(entry, language)
        block = [Paragraph(escape(label), st["heading"])]
        for line in lines:
            line = translate_proof_line(line, language)
            looks_like_hash = len(line) >= 40 and all(c in "0123456789abcdef" for c in line.lower())
            block.append(Paragraph(escape(line), st["mono"] if looks_like_hash else st["body"]))

        story += _signer_box(doc, block)

    for line in legal_lines:
        story.append(Paragraph(escape(line), st["small"]))

    originals = []
    if translate:
        for entry in entries:
            if entry.get("proof") and all(entry["proof"] is not seen for seen in originals):
                originals.append(entry["proof"])
        if originals and texts["annex_note"]:
            story += [Spacer(1, 6), Paragraph(escape(texts["annex_note"]), st["small"])]

    doc.build(story)
    return merge_pdfs([buffer.getvalue(), *originals])


def build_contract_proof(entries, title, language, single_proof=None, signer_count=None):
    """
    The proof for a contract in its language. Returns None when there is none.

    - single_proof: Signits' proof when one Signits contract covers all
      signers. Danish returns it unchanged; other languages translate it.
    - otherwise entries (one per signer) are combined.
    """
    if single_proof:
        if normalize_proof_language(language) == SIGNITS_PROOF_LANGUAGE:
            return single_proof
        texts = proof_texts(language)
        entries = [{"label": texts["signers_heading"], "proof": single_proof}]

    if not entries:
        return None

    return build_combined_proof(entries, title, language, signer_count)
