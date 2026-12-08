"""
Temporary PDF storage in PostgreSQL (encrypted).

PDFs only live here while a contract is being signed (the uploaded original,
the PDF mailed to each signer, the PDF a signer replied with, and a signed
PDF passed on to the next signer). Once a contract is completed its documents
are deleted; the signed contract is archived by SIGNITS and fetched from
there on demand.

Bytes are encrypted with AES-256-GCM before they reach the database, so a
database dump or backup alone does not expose any contract. The key comes
from the DOCUMENT_ENCRYPTION_KEY env var and never goes into the database.
Generate one with:

    python3 -c "import os,base64;print(base64.urlsafe_b64encode(os.urandom(32)).decode())"

Other code refers to a document by a reference string "doc:<document_id>",
stored in the existing *_pdf_path / pdf_path columns. load_pdf() also still
accepts a plain file path, for rows created before this module existed.
"""

import base64
import hashlib
import os
from contextlib import closing
from pathlib import Path

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from database import get_connection

REF_PREFIX = "doc:"

# Documents of contracts that have not changed for this many days are
# deleted by the daily sweep (declined, abandoned or stuck contracts).
# Keep it above the longest reminder window (3 reminders x up to 14 days),
# since reminders re-attach the stored PDF.
DOCUMENT_RETENTION_DAYS = int(os.getenv("DOCUMENT_RETENTION_DAYS", "60"))

# Uploads/references never linked to a contract are deleted after this.
ORPHAN_RETENTION_HOURS = 24

DOCUMENT_KINDS = ("original", "sent", "received", "signed")

_KEY_ID = "v1"
_AAD = b"eidasign-document-v1"
_NONCE_BYTES = 12


# --------------------------------------------------
# Encryption
# --------------------------------------------------

def _cipher():
    raw = os.getenv("DOCUMENT_ENCRYPTION_KEY")
    if not raw:
        raise RuntimeError(
            "DOCUMENT_ENCRYPTION_KEY is not set. Generate one with: "
            "python3 -c \"import os,base64;"
            "print(base64.urlsafe_b64encode(os.urandom(32)).decode())\""
        )
    key = base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4))
    if len(key) != 32:
        raise RuntimeError("DOCUMENT_ENCRYPTION_KEY must decode to 32 bytes.")
    return AESGCM(key)


def _encrypt(data):
    nonce = os.urandom(_NONCE_BYTES)
    return nonce + _cipher().encrypt(nonce, data, _AAD)


def _decrypt(blob):
    blob = bytes(blob)
    return _cipher().decrypt(blob[:_NONCE_BYTES], blob[_NONCE_BYTES:], _AAD)


# --------------------------------------------------
# References
# --------------------------------------------------

def is_document_ref(value):
    return isinstance(value, str) and value.startswith(REF_PREFIX)


def _document_id(ref):
    if not is_document_ref(ref):
        raise ValueError(f"Not a document reference: {ref!r}")
    return int(ref[len(REF_PREFIX):])


def _check_pdf(data):
    if not data or not bytes(data).startswith(b"%PDF-"):
        raise ValueError("Invalid PDF file.")


# --------------------------------------------------
# Save / load / delete
# --------------------------------------------------

def save_pdf(data, kind, contract_id=None, signer_id=None):
    """Encrypt and store a PDF. Returns its reference ("doc:<id>")."""
    if kind not in DOCUMENT_KINDS:
        raise ValueError(f"Unknown document kind: {kind}")
    _check_pdf(data)

    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                cursor.execute("""
                    INSERT INTO documents (
                        contract_id, signer_id, kind, data,
                        size_bytes, sha256, key_id
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    RETURNING document_id;
                """, (
                    contract_id,
                    signer_id,
                    kind,
                    _encrypt(bytes(data)),
                    len(data),
                    hashlib.sha256(data).hexdigest(),
                    _KEY_ID,
                ))
                document_id = cursor.fetchone()[0]

    return f"{REF_PREFIX}{document_id}"


def load_pdf(ref_or_path):
    """
    Bytes of a stored PDF. Accepts a "doc:<id>" reference, or a file path
    for rows created before documents were kept in the database.
    """
    if not ref_or_path:
        raise ValueError("No PDF reference given.")

    if not is_document_ref(ref_or_path):
        data = Path(ref_or_path).read_bytes()
        _check_pdf(data)
        return data

    with closing(get_connection()) as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT data FROM documents WHERE document_id = %s;",
                (_document_id(ref_or_path),),
            )
            row = cursor.fetchone()

    if row is None:
        raise FileNotFoundError(
            f"Document {ref_or_path} no longer exists (it is deleted once "
            "the contract is signed, or after the retention period)."
        )

    return _decrypt(row[0])


def attach_to_contract(ref, contract_id):
    """Link an upload (saved before the contract row existed) to its contract."""
    if not is_document_ref(ref):
        return
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    "UPDATE documents SET contract_id = %s WHERE document_id = %s;",
                    (contract_id, _document_id(ref)),
                )


def delete_contract_documents(contract_id):
    """Delete every working PDF of a contract. Returns how many were deleted."""
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    "DELETE FROM documents WHERE contract_id = %s;",
                    (contract_id,),
                )
                deleted = cursor.rowcount
    if deleted:
        print(f"Deleted {deleted} working PDF(s) of contract {contract_id}", flush=True)
    return deleted


def purge_expired_documents(retention_days=DOCUMENT_RETENTION_DAYS,
                            orphan_hours=ORPHAN_RETENTION_HOURS):
    """
    Safety net: delete working PDFs of contracts that have not changed for
    `retention_days`, of completed contracts, and uploads never linked to a
    contract. Returns how many documents were deleted.
    """
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                cursor.execute("""
                    DELETE FROM documents d
                    USING contracts c
                    WHERE d.contract_id = c.contract_id
                      AND (
                          c.status IN ('completed', 'signed')
                          OR c.updated_at < NOW() - make_interval(days => %s)
                      );
                """, (retention_days,))
                deleted = cursor.rowcount

                cursor.execute("""
                    DELETE FROM documents
                    WHERE contract_id IS NULL
                      AND created_at < NOW() - make_interval(hours => %s);
                """, (orphan_hours,))
                deleted += cursor.rowcount
    return deleted


# --------------------------------------------------
# Schema
# --------------------------------------------------

DOCUMENTS_TABLE_SQL = """
    CREATE TABLE IF NOT EXISTS documents (
        document_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

        -- NULL only for a moment: the upload is saved before the contract
        -- row exists and is linked right after (attach_to_contract).
        contract_id BIGINT
            REFERENCES contracts(contract_id)
            ON DELETE CASCADE,
        signer_id BIGINT
            REFERENCES contract_signers(signer_id)
            ON DELETE CASCADE,

        kind TEXT NOT NULL
            CHECK (kind IN ('original', 'sent', 'received', 'signed')),

        -- AES-256-GCM: 12-byte nonce followed by the ciphertext.
        data BYTEA NOT NULL,
        size_bytes INT NOT NULL,
        sha256 TEXT NOT NULL,          -- of the plaintext PDF
        key_id TEXT NOT NULL,

        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_documents_contract ON documents(contract_id);
    CREATE INDEX IF NOT EXISTS idx_documents_signer ON documents(signer_id);
"""


def ensure_documents_schema():
    """Idempotent migration, run at app start."""
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                cursor.execute(DOCUMENTS_TABLE_SQL)
