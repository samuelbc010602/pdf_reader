"""
Saved templates: a user's own reusable PDFs (e.g. a law firm's standard
lease contract), opened as a fresh copy in the editor each time.

Kept apart from `documents` (document_store.py) on purpose: working PDFs are
deleted automatically, templates live until the user deletes them or their
account (ON DELETE CASCADE). The PDF is encrypted with the same key
(DOCUMENT_ENCRYPTION_KEY) but its own associated data, so a template blob
cannot be swapped into the documents table or the other way round.
"""

import hashlib
import os
from contextlib import closing

from psycopg2.extras import Json, RealDictCursor

from database import get_connection
from document_store import _cipher, _KEY_ID, _NONCE_BYTES

_AAD = b"eidasign-template-v1"

MAX_TEMPLATES_PER_USER = 20
MAX_NAME_LENGTH = 120
MAX_DESCRIPTION_LENGTH = 500

TEMPLATES_TABLE_SQL = """
    CREATE TABLE IF NOT EXISTS user_templates (
        template_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        file_name TEXT NOT NULL DEFAULT 'template.pdf',
        data BYTEA NOT NULL,
        size_bytes INT NOT NULL,
        page_count INT,
        key_id TEXT NOT NULL,
        -- Saved signing setup (roles, order, reminders, ...); see
        -- routes/template_routes.py _clean_settings. NULL = none.
        settings JSONB,
        -- SHA-256 of the plain PDF, so the same document is not saved twice.
        content_hash TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
"""


def ensure_templates_schema():
    """Idempotent migration, run at app start."""
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                cursor.execute(TEMPLATES_TABLE_SQL)
                cursor.execute(
                    "CREATE INDEX IF NOT EXISTS idx_user_templates_user ON user_templates(user_id)"
                )
                cursor.execute("ALTER TABLE user_templates ADD COLUMN IF NOT EXISTS settings JSONB")
                cursor.execute("ALTER TABLE user_templates ADD COLUMN IF NOT EXISTS content_hash TEXT")
                # Backfill templates saved before content_hash existed.
                cursor.execute("SELECT template_id, data FROM user_templates WHERE content_hash IS NULL")
                for template_id, blob in cursor.fetchall():
                    cursor.execute(
                        "UPDATE user_templates SET content_hash = %s WHERE template_id = %s",
                        (content_hash(_decrypt(blob)), template_id),
                    )
                cursor.execute(
                    "CREATE INDEX IF NOT EXISTS idx_user_templates_hash ON user_templates(user_id, content_hash)"
                )
                # Role of each signer from a template's setup ("Landlord", "Tenant").
                cursor.execute("ALTER TABLE contract_signers ADD COLUMN IF NOT EXISTS signer_role TEXT")


def content_hash(pdf_bytes):
    return hashlib.sha256(bytes(pdf_bytes)).hexdigest()


def find_template_by_content(user_id, pdf_bytes):
    """Name of the user's template with exactly this PDF, or None."""
    with closing(get_connection()) as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT name FROM user_templates WHERE user_id = %s AND content_hash = %s LIMIT 1;",
                (user_id, content_hash(pdf_bytes)),
            )
            row = cursor.fetchone()
    return row[0] if row else None


def _encrypt(data):
    nonce = os.urandom(_NONCE_BYTES)
    return nonce + _cipher().encrypt(nonce, bytes(data), _AAD)


def _decrypt(blob):
    blob = bytes(blob)
    return _cipher().decrypt(blob[:_NONCE_BYTES], blob[_NONCE_BYTES:], _AAD)


_LIST_COLUMNS = "template_id, name, description, file_name, size_bytes, page_count, settings, created_at, updated_at"

# update_template(settings=KEEP) leaves the saved setup unchanged.
KEEP = object()


def list_templates(user_id):
    with closing(get_connection()) as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cursor:
            cursor.execute(
                f"SELECT {_LIST_COLUMNS} FROM user_templates WHERE user_id = %s "
                "ORDER BY lower(name), template_id;",
                (user_id,),
            )
            return cursor.fetchall()


def count_templates(user_id):
    with closing(get_connection()) as conn:
        with conn.cursor() as cursor:
            cursor.execute("SELECT COUNT(*) FROM user_templates WHERE user_id = %s;", (user_id,))
            return cursor.fetchone()[0]


def create_template(user_id, name, description, file_name, pdf_bytes, page_count, settings=None):
    """Store a new template; returns its row (without the PDF)."""
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cursor:
                cursor.execute(
                    f"""
                    INSERT INTO user_templates
                        (user_id, name, description, file_name, data, size_bytes, page_count, key_id, settings, content_hash)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    RETURNING {_LIST_COLUMNS};
                    """,
                    (user_id, name, description, file_name, _encrypt(pdf_bytes),
                     len(pdf_bytes), page_count, _KEY_ID,
                     Json(settings) if settings is not None else None,
                     content_hash(pdf_bytes)),
                )
                return cursor.fetchone()


def load_template_pdf(template_id, user_id):
    """(pdf_bytes, file_name) of the user's own template, or None."""
    with closing(get_connection()) as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT data, file_name FROM user_templates WHERE template_id = %s AND user_id = %s;",
                (template_id, user_id),
            )
            row = cursor.fetchone()
    if not row:
        return None
    return _decrypt(row[0]), row[1]


def update_template(template_id, user_id, name=None, description=None, settings=KEEP):
    """
    Rename / re-describe the user's own template, and replace (dict) or
    remove (None) its signing setup. Returns the row or None.
    """
    keep_settings = settings is KEEP
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cursor:
                cursor.execute(
                    f"""
                    UPDATE user_templates
                    SET name = COALESCE(%s, name),
                        description = COALESCE(%s, description),
                        settings = CASE WHEN %s THEN settings ELSE %s END,
                        updated_at = NOW()
                    WHERE template_id = %s AND user_id = %s
                    RETURNING {_LIST_COLUMNS};
                    """,
                    (name, description, keep_settings,
                     None if keep_settings or settings is None else Json(settings),
                     template_id, user_id),
                )
                return cursor.fetchone()


def delete_template(template_id, user_id):
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    "DELETE FROM user_templates WHERE template_id = %s AND user_id = %s;",
                    (template_id, user_id),
                )
                return cursor.rowcount > 0
