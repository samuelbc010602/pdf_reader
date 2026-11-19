"""
Page retrieval for the LLM signing check (RAG pre-filter).

Before a signed PDF is sent to the LLM we keep only the pages that are
needed to judge the signing instructions. Gemini bills every PDF page
(~258 tokens per page plus extracted text), so dropping irrelevant pages
directly reduces token usage.

The selection is deterministic (no embeddings, no extra API calls):

  Rule 0  Small documents (<= SMALL_DOC_PAGES pages) are sent unchanged.
  Rule 1  Always keep the first page (title, parties, contract metadata).
  Rule 2  Always keep the last page (signature blocks are usually last).
  Rule 3  Always keep "signature evidence" pages:
            a) text contains a signature cue word (underskrift, signature,
               dato, initialer, ...), or
            b) the page has form fields (signature/text widgets), or
            c) the page contains an image (scanned or pasted signature), or
            d) the page has (almost) no extractable text — a scan or a
               drawn signature we cannot read, so we cannot rule it out.
  Rule 4  Rank the remaining pages with BM25 against the query terms (the
          user's instructions + the signer names) and keep the best ones.
          Query terms are lower-cased, stop words removed, lightly stemmed
          (-erne/-en/-et/-er/-s/-ing...), thousand separators removed
          (8.000 -> 8000), expanded with a Danish<->English contract
          glossary (rent <-> leje, ...) and matched as prefixes for Danish
          compounds (leje -> lejemål). A page is kept when its
          score >= RELATIVE_SCORE_CUTOFF * best score, at most
          max(MIN_RANKED_PAGES, RANKED_PAGE_SHARE * pages) of them.
  Rule 5  Never send more than MAX_PAGES pages; when the cap is hit,
          rule 1-3 pages win, then the highest BM25 scores.
  Rule 6  Fallback: if nothing at all was selected (should not happen
          because of rules 1-2) the whole document is sent.

Pages keep their original order. rag_with_report() also returns which
pages were kept and why, so the LLM can be told what it is looking at.
"""

import io
import math
import re
from collections import Counter

from pypdf import PdfReader, PdfWriter

# --------------------------------------------------
# Tuning
# --------------------------------------------------

SMALL_DOC_PAGES = 3          # rule 0
MAX_PAGES = 12               # rule 5
MIN_RANKED_PAGES = 2         # rule 4
RANKED_PAGE_SHARE = 0.25     # rule 4
RELATIVE_SCORE_CUTOFF = 0.3  # rule 4
LOW_TEXT_CHARS = 40          # rule 3d
BM25_K1 = 1.5
BM25_B = 0.75

# Rule 3a: words that indicate signatures / signing blocks (Danish + English).
SIGNATURE_CUES = {
    "underskrift", "underskrifter", "underskriver", "underskrevet",
    "underskriv", "signatur", "signature", "signatures", "signed",
    "signer", "signatory", "signing", "initialer", "initials",
    "dato", "date", "sted", "place", "navn", "name", "vitterlighedsvidne",
    "witness", "mitid", "stempel", "stamp",
}

# Words ignored when ranking (Danish + English stop words and the generic
# words of our own LLM system prompt).
STOP_WORDS = {
    # English
    "the", "and", "for", "are", "but", "not", "you", "all", "any", "can",
    "her", "was", "one", "our", "out", "has", "have", "had", "his", "how",
    "its", "may", "who", "did", "this", "that", "with", "from", "they",
    "will", "would", "there", "their", "what", "about", "which", "when",
    "make", "like", "into", "than", "then", "them", "these", "some",
    "should", "must", "check", "please", "ensure", "document", "pdf",
    "page", "pages", "contract", "also", "only", "each", "every", "does",
    # Danish
    "og", "at", "den", "det", "der", "til", "som", "med", "for", "har",
    "ikke", "var", "vil", "kan", "skal", "fra", "eller", "hvis", "men",
    "også", "deres", "dette", "denne", "disse", "være", "blive", "bliver",
    "efter", "over", "under", "hvor", "når", "alle", "nogen", "noget",
    "sin", "sine", "sit", "hans", "hendes", "jeg", "vores", "jer", "dem",
    "kontrakt", "kontrakten", "dokument", "dokumentet", "side", "siden",
    "tjek", "kontroller", "sørg", "venligst",
}

# Danish <-> English contract vocabulary, so English instructions find Danish
# pages and vice versa. Each group is treated as one concept.
GLOSSARY = [
    {"rent", "leje", "husleje"},
    {"tenant", "lejer"},
    {"landlord", "udlejer"},
    {"deposit", "depositum"},
    {"monthly", "month", "måned", "månedlig"},
    {"price", "pris", "beløb", "amount"},
    {"salary", "løn", "wage"},
    {"payment", "betaling", "pay", "betale"},
    {"termination", "notice", "opsigelse", "varsel"},
    {"electricity", "el", "strøm"},
    {"heating", "heat", "varme"},
    {"water", "vand"},
    {"address", "adresse"},
    {"name", "navn"},
    {"date", "dato"},
    {"signature", "sign", "signed", "underskrift", "underskriv", "underskrevet"},
    {"buyer", "køber"},
    {"seller", "sælger"},
    {"employee", "medarbejder", "lønmodtager"},
    {"employer", "arbejdsgiver"},
    {"period", "periode", "term"},
    {"start", "begin", "tiltrædelse", "ikrafttræden"},
    {"pets", "pet", "husdyr"},
    {"maintenance", "vedligeholdelse"},
    {"insurance", "forsikring"},
    {"penalty", "bod"},
    {"confidentiality", "tavshedspligt", "fortrolighed"},
]

_WORD = re.compile(r"[0-9a-zæøåäöüé]+", re.IGNORECASE)
# 8.000 / 8,000 / 8 000 -> 8000 (thousand separators)
_THOUSANDS = re.compile(r"(?<=\d)[.,\s](?=\d{3}\b)")
_SUFFIXES = ("erne", "ene", "ers", "en", "et", "er", "es", "ing", "ed", "s", "e")


# --------------------------------------------------
# Text helpers
# --------------------------------------------------

def _stem(word):
    """Very light Danish/English suffix stripping so 'underskriften' ~ 'underskrift'."""
    for suffix in _SUFFIXES:
        if len(word) - len(suffix) >= 4 and word.endswith(suffix):
            return word[: -len(suffix)]
    return word


def _tokens(text):
    text = _THOUSANDS.sub("", text or "")
    return [
        _stem(word)
        for word in (w.lower() for w in _WORD.findall(text))
        if len(word) >= 2 and word not in STOP_WORDS
    ]


_GLOSSARY_STEMS = [{_stem(w) for w in group} for group in GLOSSARY]


def _expand(terms):
    """Add the other-language words for every glossary concept in terms."""
    expanded = set(terms)
    for group in _GLOSSARY_STEMS:
        if group & expanded:
            expanded |= group
    return expanded


def _matches(term, token):
    """Exact match, or prefix match for Danish compounds (leje -> lejen, lejemål)."""
    return token == term or (len(term) >= 4 and token.startswith(term))


def split_prompt(prompt):
    """
    The prompt is "<instructions>\\n\\n Additional context: \\n\\n<signers...>"
    (see signing_service/mcp_handlers.format_prompt). Returns the
    instructions and the signer names/emails found in the context.
    """
    instructions, _, context = (prompt or "").partition("Additional context:")
    names = re.findall(r"""['"](?:signer_name|name)['"]\s*:\s*['"]([^'"]+)['"]""", context)
    mails = re.findall(r"[\w.+-]+@[\w-]+\.[\w.]+", context)
    return instructions.strip(), names + mails


# --------------------------------------------------
# Page features
# --------------------------------------------------

def _page_text(page):
    try:
        return page.extract_text() or ""
    except Exception:
        return ""


def _has_images(page):
    try:
        resources = page.get("/Resources") or {}
        xobjects = resources.get("/XObject") or {}
        for ref in xobjects.values():
            obj = ref.get_object()
            if obj.get("/Subtype") == "/Image":
                return True
            # Form XObjects can wrap images (e.g. stamped signatures).
            if obj.get("/Subtype") == "/Form":
                inner = (obj.get("/Resources") or {}).get("/XObject") or {}
                if any(r.get_object().get("/Subtype") == "/Image" for r in inner.values()):
                    return True
    except Exception:
        pass
    return False


def _has_form_fields(page):
    try:
        for annot in page.get("/Annots") or []:
            if annot.get_object().get("/Subtype") == "/Widget":
                return True
    except Exception:
        pass
    return False


# --------------------------------------------------
# BM25
# --------------------------------------------------

def _bm25_scores(page_tokens, query_terms):
    n = len(page_tokens)
    if not query_terms or n == 0:
        return [0.0] * n

    avg_len = sum(len(t) for t in page_tokens) / n or 1
    # Term frequency per page, counting prefix matches.
    page_tf = [
        {term: sum(1 for token in tokens if _matches(term, token)) for term in query_terms}
        for tokens in page_tokens
    ]
    doc_freq = Counter()
    for tf in page_tf:
        doc_freq.update(term for term, count in tf.items() if count)

    scores = []
    for tokens, tf in zip(page_tokens, page_tf):
        length = len(tokens) or 1
        score = 0.0
        for term in query_terms:
            freq = tf[term]
            if not freq:
                continue
            idf = math.log(1 + (n - doc_freq[term] + 0.5) / (doc_freq[term] + 0.5))
            score += idf * freq * (BM25_K1 + 1) / (
                freq + BM25_K1 * (1 - BM25_B + BM25_B * length / avg_len)
            )
        scores.append(score)
    return scores


# --------------------------------------------------
# Public API
# --------------------------------------------------

def select_pages(pdf_bytes, prompt):
    """
    Decide which pages to keep. Returns (kept_indices, report) where
    report = {"total_pages", "kept": [{"page", "reasons", "score"}], "rule0"}.
    """
    reader = PdfReader(io.BytesIO(pdf_bytes))
    total = len(reader.pages)
    report = {"total_pages": total, "kept": [], "rule0": False}

    if total <= SMALL_DOC_PAGES:
        report["rule0"] = True
        report["kept"] = [{"page": i + 1, "reasons": ["small document"], "score": None} for i in range(total)]
        return list(range(total)), report

    instructions, people = split_prompt(prompt)
    query_terms = _expand(set(_tokens(instructions))) | set(_tokens(" ".join(people)))
    cue_stems = {_stem(w) for w in SIGNATURE_CUES}

    texts = [_page_text(page) for page in reader.pages]
    page_tokens = [_tokens(text) for text in texts]
    scores = _bm25_scores(page_tokens, query_terms)

    reasons = {i: [] for i in range(total)}

    # Rules 1-3: always keep.
    reasons[0].append("first page")
    reasons[total - 1].append("last page")
    for i, page in enumerate(reader.pages):
        if any(_matches(cue, token) for cue in cue_stems for token in page_tokens[i]):
            reasons[i].append("signature words")
        if _has_form_fields(page):
            reasons[i].append("form fields")
        if _has_images(page):
            reasons[i].append("image (possible signature/scan)")
        if len(texts[i].strip()) < LOW_TEXT_CHARS:
            reasons[i].append("little or no text (scan/drawing)")

    mandatory = [i for i in range(total) if reasons[i]]

    # Rule 4: best BM25 pages among the rest.
    best = max(scores) if scores else 0
    ranked_limit = max(MIN_RANKED_PAGES, math.ceil(RANKED_PAGE_SHARE * total))
    ranked = sorted(
        (i for i in range(total) if i not in mandatory and best > 0
         and scores[i] >= RELATIVE_SCORE_CUTOFF * best),
        key=lambda i: scores[i],
        reverse=True,
    )[:ranked_limit]
    for i in ranked:
        reasons[i].append("matches instructions")

    # Rule 5: page cap (mandatory first, highest scores first within each group).
    candidates = sorted(mandatory, key=lambda i: -scores[i]) + ranked
    kept = sorted(candidates[:MAX_PAGES])

    # Rule 6: fallback.
    if not kept:
        kept = list(range(total))
        for i in kept:
            reasons[i].append("fallback: nothing selected")

    report["kept"] = [
        {"page": i + 1, "reasons": reasons[i], "score": round(scores[i], 2)}
        for i in kept
    ]
    return kept, report


def rag_with_report(pdf_bytes: bytes, prompt: str):
    """Return (filtered_pdf_bytes, report)."""
    kept, report = select_pages(pdf_bytes, prompt)

    if len(kept) == report["total_pages"]:
        return pdf_bytes, report

    reader = PdfReader(io.BytesIO(pdf_bytes))
    writer = PdfWriter()
    for index in kept:
        writer.add_page(reader.pages[index])

    output = io.BytesIO()
    writer.write(output)
    return output.getvalue(), report


def rag(pdf_bytes: bytes, prompt: str) -> bytes:
    """Filtered PDF only (kept for backwards compatibility)."""
    return rag_with_report(pdf_bytes, prompt)[0]


def describe_selection(report):
    """Short note for the LLM about which pages it receives."""
    total = report["total_pages"]
    pages = [entry["page"] for entry in report["kept"]]
    if len(pages) == total:
        return f"The attached PDF contains all {total} page(s) of the document."
    return (
        f"To save tokens, the attached PDF contains only pages {', '.join(map(str, pages))} "
        f"of the original {total}-page document (first and last page, pages with "
        "signatures, form fields, images or little text, and pages matching the "
        "instructions). Omitted pages were judged irrelevant to the instructions; "
        "do not treat their absence as missing content."
    )
