import os
from contextlib import closing

import psycopg2
from psycopg2.extras import RealDictCursor
from werkzeug.security import generate_password_hash
from contextlib import closing

def get_connection():
    # Defaults match local development; the server sets DB_HOST etc.
    return psycopg2.connect(
        dbname=os.getenv("DB_NAME", "pdf_reader"),
        user=os.getenv("DB_USER", "samuel_cadell"),
        password=os.environ["DB_PASSWORD"],
        host=os.getenv("DB_HOST", "localhost"),
        port=int(os.getenv("DB_PORT", "5433")),
        # e.g. "-c search_path=e2e_test": the test stack's own schema.
        options=os.getenv("DB_OPTIONS") or None,
    )




# --------------------------------------------------
# CREATE CONTRACT AND SIGNERS
# --------------------------------------------------

def create_contract_in_db(
    user_id,
    title,
    name,
    mail,
    sign_method,
    ordering_matters,
    pdf_path,
    signers,
    signSamePdf,
    waitForPdfApproval,
    llm_signing_prompt,
    llm_check,
    sanity_check
):
    """
    Creates one contract and all its signer records.

    Returns:
        contract_id, signer_ids
    """

    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:

                cursor.execute("""
                    INSERT INTO contracts (
                        user_id,
                        title,
                        sender_name,
                        sender_mail,
                        sign_method,
                        ordering_matters,
                        pdf_path,
                        signSamePdf,
                        waitForPdfApproval,
                        llm_check,
                        llm_signing_prompt,
                        sanity_check,
                        status
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'pending')
                    RETURNING contract_id;
                """, (
                    user_id,
                    title,
                    name,
                    mail,
                    sign_method,
                    ordering_matters,
                    str(pdf_path),
                    signSamePdf,
                    waitForPdfApproval,
                    llm_check,
                    llm_signing_prompt,
                    sanity_check
                ))

                contract_id = cursor.fetchone()[0]
                signer_ids = []
                
                # Signer rows for every contract. In the direct flow (no PDF
                # approval) SIGNITS drives the signing; the rows only record who
                # signs, and claim_due_signers leaves them alone.
                for position, signer in enumerate(signers, start=1):

                    import uuid

                    mail_reference = uuid.uuid4().hex

                    cursor.execute("""
                        INSERT INTO contract_signers (
                            contract_id,
                            position,
                            signer_name,
                            signer_mail,
                            mail_reference,
                            ordering_matters,
                            signer_role
                        )
                        VALUES (%s, %s, %s, %s, %s, %s, %s)
                        RETURNING signer_id;
                    """, (
                        contract_id,
                        position,
                        signer["name"],
                        signer["mail"],
                        mail_reference,
                        ordering_matters,
                        signer.get("role"),
                    ))

                    signer_ids.append(cursor.fetchone()[0])

    return contract_id, signer_ids


# --------------------------------------------------
# GET SIGNER WITH CONTRACT INFORMATION
# --------------------------------------------------


def get_signer(signer_id):
    with closing(get_connection()) as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cursor:

            cursor.execute("""
                SELECT
                    s.signer_id,
                    s.contract_id,
                    s.position,
                    s.signer_name,
                    s.signer_mail,
                    s.mail_reference,
                    s.status,
                    s.received_pdf_path,
                    s.mail_message_id,
                    s.signits_contract_id,
                    s.signed_pdf_path,
                    s.next_check_at,
                    s.last_checked_at,
                    s.error,
                    s.retries,
                    s.sent_pdf_path,
                    s.email_received_at,
                    s.eid_sent_at,
                    s.signed_at,
                    s.declined_at,
                    s.mail_sent_count,
                    s.eid_sent_count,
                    s.link_token_hash,
                    s.link_opened_at,
                    s.link_failed_attempts,
                    s.link_locked_until,
                    s.link_version,
                    s.link_expires_at,
                    s.eid_sign_url,
                    s.llm_status,

                    c.title,
                    c.sender_name,
                    c.sender_mail,
                    c.sign_method,
                    c.ordering_matters,
                    c.pdf_path,
                    c.signSamePdf,
                    c.waitForPdfApproval,
                    c.signits_contract_id AS contract_signits_contract_id,
                    c.llm_check,
                    c.llm_signing_prompt,
                    c.sanity_check,
                    c.language,
                    c.user_id,
                    c.notify_sender,
                    c.app_base_url,
                    c.signer_password_hash

                FROM contract_signers s
                JOIN contracts c
                    ON c.contract_id = s.contract_id

                WHERE s.signer_id = %s;
            """, (signer_id,))

            return cursor.fetchone()

     


# --------------------------------------------------
# UPDATE SIGNER
# --------------------------------------------------

def update_signer(signer_id, **fields):

    allowed_fields = {
        "status",
        "mail_sent_at",
        "received_pdf_path",
        "mail_message_id",
        "signits_contract_id",
        "signed_pdf_path",
        "next_check_at",
        "last_checked_at",
        "error",
        "llm_status",
        "llm_check",
        "retries",
        "sent_pdf_path",
        "email_received_at",
        "eid_sent_at",
        "signed_at",
        "declined_at",
        "reminder_count",
        "last_reminder_at",
        "link_token_hash",
        "link_opened_at",
        "link_failed_attempts",
        "link_locked_until",
        "link_version",
        "link_expires_at",
        "eid_sign_url",
    }
    
    print("in update_signer for signer_id",signer_id)

    if not fields:
        return

    if not set(fields).issubset(allowed_fields):
        raise ValueError("Invalid signer update field")

    assignments = ", ".join(
        f"{field} = %s" for field in fields
    )

    values = list(fields.values())
    values.append(signer_id)

    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:

                cursor.execute(
                    f"""
                    UPDATE contract_signers
                    SET {assignments},
                        updated_at = NOW()
                    WHERE signer_id = %s;
                    """,
                    values
                )
    print(f"updated signer {signer_id}: {sorted(fields)}")


# --------------------------------------------------
# UPDATE CONTRACT STATUS
# --------------------------------------------------

def refresh_contract_status(contract_id):
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:

                cursor.execute("""
                    SELECT
                        COUNT(*),
                        COUNT(*) FILTER (
                            WHERE status = 'completed'
                        ),
                        COUNT(*) FILTER (
                            WHERE status = 'declined'
                        ),
                        COUNT(*) FILTER (
                            WHERE status = 'failed'
                        )
                    FROM contract_signers
                    WHERE contract_id = %s;
                """, (contract_id,))

                total, completed, declined, failed = cursor.fetchone()

                if total == 0:
                    status = "pending"

                elif completed == total:
                    status = "completed"

                elif failed:
                    status = "failed"

                elif declined:
                    status = "declined"

                else:
                    status = "in_progress"

                cursor.execute("""
                    UPDATE contracts
                    SET status = %s,
                        updated_at = NOW()
                    WHERE contract_id = %s;
                """, (status, contract_id))


# --------------------------------------------------
# START NEXT ORDERED SIGNER
# --------------------------------------------------


def get_next_ordered_signer(contract_id):

    with closing(get_connection()) as conn:
        with conn.cursor() as cursor:

            cursor.execute("""
                SELECT signer_id, status
                FROM contract_signers
                WHERE contract_id = %s
                ORDER BY position ASC;
            """, (contract_id,))

            signers = cursor.fetchall()

    for signer_id, status in signers:

        if status in ("failed", "declined"):
            return None

        if status == "completed":
            continue

        if status == "queued":
            return signer_id

        return None

    return None



# --------------------------------------------------
# CLAIM DUE SIGNERS
# --------------------------------------------------

def claim_due_signers(limit=100, lease_seconds=120):
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                # Define the SQL query
                query = """
                    WITH due_signers AS (

                        SELECT cs.signer_id, cs.next_check_at AS check_at

                        FROM contract_signers cs

                        WHERE cs.status IN (
                            'queued',
                            'awaiting_email',
                            'awaiting_eid_approval',
                            'awaiting_user_confirmation',
                            -- Only due when a submission's lease ran out
                            -- (worker died, or SIGNITS failed): retried.
                            'submitting_eid'
                        )

                        -- Direct flow: SIGNITS drives it (check_contract).
                        AND EXISTS (
                            SELECT 1 FROM contracts pc
                            WHERE pc.contract_id = cs.contract_id
                              AND pc.waitForPdfApproval = TRUE
                        )

                        AND (
                            cs.next_check_at IS NULL
                            OR cs.next_check_at <= NOW()
                        )

                        AND (
                            cs.ordering_matters = FALSE
                            OR NOT EXISTS (
                                SELECT 1
                                FROM contract_signers previous
                                WHERE previous.contract_id = cs.contract_id
                                AND previous.position < cs.position
                                AND previous.status NOT IN ('signed', 'completed')
                            )
                        )

                        ORDER BY cs.next_check_at ASC NULLS FIRST
                        LIMIT %s
                        FOR UPDATE OF cs SKIP LOCKED
                    ),

                    due_contracts AS (

                        SELECT
                            c.contract_id,
                            c.signits_next_check_at AS check_at

                        FROM contracts c

                        -- Stop polling once Signits reports a final status.
                        WHERE c.status NOT IN ('completed', 'signed', 'declined', 'cancelled', 'failed')
                          AND (
                              c.signits_next_check_at IS NULL
                              OR c.signits_next_check_at <= NOW()
                          )
                          AND (c.waitForPdfApproval = False)

                        ORDER BY c.signits_next_check_at ASC NULLS FIRST
                        LIMIT %s
                        FOR UPDATE OF c SKIP LOCKED
                    ),

                    ranked_items AS (

                        SELECT *
                        FROM (
                            SELECT
                                'signer' AS item_type,
                                signer_id AS item_id,
                                check_at
                            FROM due_signers

                            UNION ALL

                            SELECT
                                'contract' AS item_type,
                                contract_id AS item_id,
                                check_at
                            FROM due_contracts
                        ) items

                        ORDER BY check_at ASC NULLS FIRST
                        LIMIT %s
                    ),

                    claimed_signers AS (

                        UPDATE contract_signers cs

                        SET next_check_at =
                            NOW() + (%s * INTERVAL '1 second'),
                            updated_at = NOW()

                        FROM ranked_items r

                        WHERE r.item_type = 'signer'
                          AND cs.signer_id = r.item_id

                        RETURNING
                            'signer' AS item_type,
                            cs.signer_id AS item_id
                    ),

                    claimed_contracts AS (

                        UPDATE contracts c

                        SET signits_next_check_at =
                            NOW() + (%s * INTERVAL '1 second'),
                            updated_at = NOW()

                        FROM ranked_items r

                        WHERE r.item_type = 'contract'
                          AND c.contract_id = r.item_id

                        RETURNING
                            'contract' AS item_type,
                            c.contract_id AS item_id
                    )

                    SELECT item_type, item_id
                    FROM claimed_signers

                    UNION ALL

                    SELECT item_type, item_id
                    FROM claimed_contracts;
                """
                # Construct the query for psql testing
                formatted_query = query % (
                    limit,
                    limit,
                    limit,
                    lease_seconds,
                    lease_seconds
                )
                print("\nQuery for psql:")
                #print(formatted_query)

                # Execute the query
                cursor.execute(query, (
                    limit,
                    limit,
                    limit,
                    lease_seconds,
                    lease_seconds
                ))

                # Fetch and return the results
                return [
                    (row[0], row[1])
                    for row in cursor.fetchall()
                ]


def get_userid(name, mail):
    with closing(get_connection()) as conn:
        with conn.cursor() as cursor:

            cursor.execute("""
                SELECT user_id
                FROM users
                WHERE name = %s AND mail = %s;
            """, (name, mail))

            result = cursor.fetchone()

            return result[0] if result else None
            

def complete_all_signers(contract_id):

    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:

                cursor.execute("""
                    UPDATE contract_signers
                    SET status = 'completed',
                        signed = TRUE,
                        next_check_at = NULL,
                        error = NULL,
                        updated_at = NOW()
                    WHERE contract_id = %s;
                """, (contract_id,))

                cursor.execute("""
                    UPDATE contracts
                    SET status = 'completed',
                        signits_next_check_at = NULL,
                        signits_last_checked_at = NOW(),
                        signits_error = NULL,
                        updated_at = NOW()
                    WHERE contract_id = %s;
                """, (contract_id,))


def execute_query(query, params=(), fetchone=False, fetchall=False):
    """Execute a database query and optionally return its results."""
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                cursor.execute(query, params)

                if fetchone:
                    return cursor.fetchone()

                if fetchall:
                    return cursor.fetchall()


# --------------------------------------------------
# Signer operations
# --------------------------------------------------

def claim_signer(signer_id):
    return execute_query("""
        UPDATE contract_signers
        SET status = 'sending_mail',
            updated_at = NOW()
        WHERE signer_id = %s
          AND status = 'queued'
        RETURNING signer_id;
    """, (signer_id,), fetchone=True)


def get_contract_id_from_signer(signer_id):
    try:
        signer_id = int(signer_id)
    except (ValueError, TypeError):
        raise ValueError(
            f"Invalid signer_id: {signer_id}. It must be an integer."
        )

    result = execute_query("""
        SELECT contract_id
        FROM contract_signers
        WHERE signer_id = %s;
    """, (signer_id,), fetchone=True)

    if result is None:
        raise ValueError(f"No contract found for signer_id {signer_id}")

    return result[0]


def get_id_from_signer(signer_id, signits=False):
    contract_id = get_contract_id_from_signer(signer_id)

    if not signits:
        return contract_id

    result = execute_query("""
        SELECT signits_contract_id
        FROM contract_signers
        WHERE contract_id = %s
          AND signits_contract_id IS NOT NULL
          AND signits_contract_id != 'NO_ID'
        ORDER BY position DESC
        LIMIT 1;
    """, (contract_id,), fetchone=True)

    return result[0] if result else "NO_ID"

def get_id_from_contract(contract_id):

    result = execute_query("""
        SELECT signits_contract_id
        FROM contracts
        WHERE contract_id = %s
        LIMIT 1;
    """, (contract_id,), fetchone=True)

    return result[0] if result else "NO_ID"



# --------------------------------------------------
# Contract operations
# --------------------------------------------------

def get_contract_options(contract_id):
    row = execute_query("""
        SELECT signSamePdf, waitForPdfApproval
        FROM contracts
        WHERE contract_id = %s;
    """, (contract_id,), fetchone=True)

    if row is None:
        raise ValueError(f"Contract {contract_id} not found")

    return {
        "signSamePdf": bool(row[0]),
        "waitForPdfApproval": bool(row[1]),
    }


def update_past_contracts(
    contract_id,
    signits_contract_id,
    add_to_past_contracts=False
):
    # One statement on a locked row, and never the same id twice, so signers
    # that finish at the same moment cannot lose or duplicate an id.
    execute_query("""
        WITH c AS (
            SELECT contract_id,
                   COALESCE(past_contracts, ARRAY[]::text[]) AS past,
                   CASE WHEN %s THEN %s ELSE signits_contract_id END AS previous
            FROM contracts
            WHERE contract_id = %s
            FOR UPDATE
        )
        UPDATE contracts
        SET past_contracts = CASE
                WHEN c.previous IS NOT NULL
                     AND c.previous != 'NO_ID'
                     AND NOT (c.previous = ANY(c.past))
                THEN array_append(c.past, c.previous)
                ELSE c.past
            END,
            signits_contract_id = %s,
            updated_at = NOW()
        FROM c
        WHERE contracts.contract_id = c.contract_id;
    """, (
        add_to_past_contracts,
        signits_contract_id,
        contract_id,
        signits_contract_id,
    ))
    
def update_contract_with_signits_id(contract_id, signits_contract_id):
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                cursor.execute("""
                    UPDATE contracts
                    SET signits_contract_id = %s,
                        updated_at = NOW()
                    WHERE contract_id = %s
                    RETURNING contract_id;
                """, (signits_contract_id, contract_id))

                if cursor.fetchone() is None:
                    raise ValueError(f"Contract {contract_id} not found")

def update_contract(contract_id, **fields):

    allowed_fields = {
        "title",
        "sender_name",
        "sender_mail",
        "sign_method",
        "ordering_matters",
        "pdf_path",
        "status",
        "signits_contract_id",
        "past_contracts",
        "signSamePdf",
        "waitForPdfApproval",
        "signits_next_check_at",
        "signits_last_checked_at",
        "signits_error",
        "llm_check",
        "language",
        "reminders_enabled",
        "reminder_interval_days",
        "notify_sender",
        "app_base_url",
        "terms_version",
        "signer_password_hash",
    }

    print("in update_contract for contract_id", contract_id)

    if not fields:
        return

    if not set(fields).issubset(allowed_fields):
        raise ValueError("Invalid contract update field")

    assignments = ", ".join(
        f"{field} = %s" for field in fields
    )

    values = list(fields.values())
    values.append(contract_id)

    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    f"""
                    UPDATE contracts
                    SET {assignments},
                        updated_at = NOW()
                    WHERE contract_id = %s;
                    """,
                    values
                )

    print(f"updated contract {contract_id}: {sorted(fields)}")
    
def get_all_signers_for_contract(contract_id):
    with closing(get_connection()) as conn:
        with conn.cursor() as cursor:
            cursor.execute("""
                SELECT signer_id, position, status
                FROM contract_signers
                WHERE contract_id = %s
                ORDER BY position ASC
            """, (contract_id,))
            return [
                {
                    "signer_id": row[0],
                    "position": row[1],
                    "status": row[2]
                }
                for row in cursor.fetchall()
            ]


def check_wait_confirmation(contract_id):
  """Getter: Retrieves the current wait_confirmation value for a contract."""
  with closing(get_connection()) as conn:
    with conn.cursor() as cursor:
      cursor.execute(
          """
                SELECT wait_confirmation
                FROM contracts 
                WHERE contract_id = %s     
            """,
          (contract_id,),
      )
      row = cursor.fetchone()
      # Return the boolean value if row exists, else None/False
      return row[0] if row else None


def set_wait_confirmation(contract_id, confirmation):
  """Setter: Sets wait_confirmation to True if keyword is not None,

  otherwise False, and updates the database.
  """
  with closing(get_connection()) as conn:
    with conn.cursor() as cursor:
      cursor.execute(
          """
                UPDATE contracts 
                SET wait_confirmation = %s 
                WHERE contract_id = %s
            """,
          (confirmation, contract_id),
      )
      conn.commit()


def update_retries(signer_id):
    with closing(get_connection()) as conn:
        with conn.cursor() as cursor:
            cursor.execute("""
                update contract_signers
                set retries = retries + 1
                where signer_id = %s           
            """,
            (signer_id,),
            )
            conn.commit()
        
        

# --------------------------------------------------
# GUEST CONTRACT ACCESS (link sent by mail, no account)
# --------------------------------------------------

import hashlib
import secrets

GUEST_ACCESS_DAYS = 60


def ensure_guest_access_schema():
    """
    Idempotent migration, run at app start:
    - guest contracts have no owner, so contracts.user_id must allow NULL
    - make sure the access token table exists
    """
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                cursor.execute("""
                    ALTER TABLE contracts
                    ALTER COLUMN user_id DROP NOT NULL;
                """)
                cursor.execute("""
                    CREATE TABLE IF NOT EXISTS contract_access_tokens (
                        id SERIAL PRIMARY KEY,
                        contract_id INTEGER NOT NULL
                            REFERENCES contracts(contract_id) ON DELETE CASCADE,
                        token_hash TEXT NOT NULL UNIQUE,
                        expires_at TIMESTAMPTZ NOT NULL,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                        used_at TIMESTAMPTZ,
                        access_email TEXT NOT NULL
                    );
                """)
                cursor.execute("""
                    CREATE INDEX IF NOT EXISTS idx_contract_access_tokens_hash
                    ON contract_access_tokens(token_hash);
                """)


def _hash_token(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_contract_access_token(contract_id, access_email, days=GUEST_ACCESS_DAYS):
    """Create an access token for one contract. Only the hash is stored."""
    token = secrets.token_urlsafe(32)

    execute_query("""
        INSERT INTO contract_access_tokens (
            contract_id, token_hash, expires_at, access_email
        )
        VALUES (%s, %s, NOW() + (%s || ' days')::interval, %s);
    """, (contract_id, _hash_token(token), str(days), access_email))

    return token


def get_contract_id_for_token(token):
    """Return the contract_id for a valid, unexpired token (else None)."""
    if not token or len(token) > 200:
        return None

    row = execute_query("""
        UPDATE contract_access_tokens
        SET used_at = NOW()
        WHERE token_hash = %s
          AND expires_at > NOW()
        RETURNING contract_id;
    """, (_hash_token(token),), fetchone=True)

    return row[0] if row else None


# --------------------------------------------------
# SIGNING HISTORY (timestamps per step + resend support)
# --------------------------------------------------

SIGNER_HISTORY_COLUMNS = {
    # The exact PDF mailed to this signer (used when re-sending the mail).
    "sent_pdf_path": "TEXT",
    "email_received_at": "TIMESTAMPTZ",
    "eid_sent_at": "TIMESTAMPTZ",
    "signed_at": "TIMESTAMPTZ",
    "declined_at": "TIMESTAMPTZ",
    "mail_sent_count": "INT NOT NULL DEFAULT 0",
    "eid_sent_count": "INT NOT NULL DEFAULT 0",
}


def ensure_signer_history_schema():
    """Idempotent migration, run at app start: add the signing history columns."""
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                for column, definition in SIGNER_HISTORY_COLUMNS.items():
                    cursor.execute(
                        f"ALTER TABLE contract_signers "
                        f"ADD COLUMN IF NOT EXISTS {column} {definition};"
                    )


_COUNTER_FIELDS = {"mail_sent_count", "eid_sent_count"}


def increment_signer_counter(signer_id, field):
    if field not in _COUNTER_FIELDS:
        raise ValueError("Invalid signer counter field")

    execute_query(f"""
        UPDATE contract_signers
        SET {field} = COALESCE({field}, 0) + 1,
            updated_at = NOW()
        WHERE signer_id = %s;
    """, (signer_id,))


def transition_signer_status(signer_id, from_statuses, to_status, lease_seconds=None):
    """
    Atomically move a signer from one of `from_statuses` to `to_status`.
    Returns True if this call made the change (guards against double clicks
    and the beat worker picking the signer up at the same time).
    lease_seconds: the beat may pick the signer up again only after this
    long (None: immediately).
    """
    row = execute_query("""
        UPDATE contract_signers
        SET status = %s,
            next_check_at = CASE WHEN %s::int IS NULL THEN NULL
                                 ELSE NOW() + make_interval(secs => %s::int) END,
            error = NULL,
            updated_at = NOW()
        WHERE signer_id = %s
          AND status = ANY(%s)
        RETURNING signer_id;
    """, (to_status, lease_seconds, lease_seconds, signer_id, list(from_statuses)), fetchone=True)

    return row is not None



# --------------------------------------------------
# LANGUAGE (site language per user, mail language per contract)
# --------------------------------------------------

def ensure_language_schema():
    """Idempotent migration, run at app start: language columns."""
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                cursor.execute("""
                    ALTER TABLE users
                    ADD COLUMN IF NOT EXISTS language TEXT NOT NULL DEFAULT 'en';
                """)
                cursor.execute("""
                    ALTER TABLE contracts
                    ADD COLUMN IF NOT EXISTS language TEXT NOT NULL DEFAULT 'en';
                """)



# --------------------------------------------------
# REMINDERS AND SENDER NOTIFICATIONS
# --------------------------------------------------

def ensure_reminder_schema():
    """
    Idempotent migration, run at app start. Existing contracts get the new
    features switched off (DEFAULT FALSE), so signers in an ongoing signing
    do not suddenly receive reminders; new contracts set them explicitly.
    """
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                for statement in (
                    "ALTER TABLE contracts ADD COLUMN IF NOT EXISTS reminders_enabled BOOLEAN NOT NULL DEFAULT FALSE",
                    "ALTER TABLE contracts ADD COLUMN IF NOT EXISTS reminder_interval_days INT NOT NULL DEFAULT 3",
                    "ALTER TABLE contracts ADD COLUMN IF NOT EXISTS notify_sender BOOLEAN NOT NULL DEFAULT FALSE",
                    "ALTER TABLE contracts ADD COLUMN IF NOT EXISTS app_base_url TEXT",
                    "ALTER TABLE contracts ADD COLUMN IF NOT EXISTS completion_notified_at TIMESTAMPTZ",
                    "ALTER TABLE contract_signers ADD COLUMN IF NOT EXISTS reminder_count INT NOT NULL DEFAULT 0",
                    "ALTER TABLE contract_signers ADD COLUMN IF NOT EXISTS last_reminder_at TIMESTAMPTZ",
                ):
                    cursor.execute(statement)


def claim_due_reminders(max_reminders, day_seconds, limit=50):
    """
    Signers waiting longer than their contract's reminder interval (since the
    stage started or the last reminder) and with reminders left. Counts the
    reminder and stamps last_reminder_at in the same statement, so a signer is
    never claimed twice. Returns [(signer_id, status), ...].
    """
    return execute_query("""
        WITH due AS (
            SELECT s.signer_id
            FROM contract_signers s
            JOIN contracts c ON c.contract_id = s.contract_id
            WHERE c.reminders_enabled
              AND s.status IN ('awaiting_email', 'awaiting_eid_approval')
              AND s.reminder_count < %(max)s
              -- GREATEST ignores NULLs: the later of stage start / last reminder
              AND GREATEST(
                    s.last_reminder_at,
                    CASE WHEN s.status = 'awaiting_email'
                         THEN s.mail_sent_at
                         ELSE s.eid_sent_at
                    END
                  ) <= NOW() - make_interval(secs => c.reminder_interval_days * %(day)s)
            ORDER BY s.signer_id
            LIMIT %(limit)s
            FOR UPDATE OF s SKIP LOCKED
        )
        UPDATE contract_signers s
        SET reminder_count = s.reminder_count + 1,
            last_reminder_at = NOW(),
            updated_at = NOW()
        FROM due
        WHERE s.signer_id = due.signer_id
        RETURNING s.signer_id, s.status;
    """, {"max": max_reminders, "day": day_seconds, "limit": limit}, fetchall=True) or []


def increment_mail_sent_count(signer_id):
    increment_signer_counter(signer_id, "mail_sent_count")


def get_contract_notification_info(contract_id):
    row = execute_query("""
        SELECT title, sender_name, sender_mail, language, notify_sender,
               app_base_url, user_id, status
        FROM contracts
        WHERE contract_id = %s
    """, (contract_id,), fetchone=True)

    if not row:
        return None

    keys = ("title", "sender_name", "sender_mail", "language", "notify_sender",
            "app_base_url", "user_id", "status")
    return dict(zip(keys, row))


def mark_completion_notified(contract_id):
    """True only for the first caller (guards against duplicate mails)."""
    row = execute_query("""
        UPDATE contracts
        SET completion_notified_at = NOW()
        WHERE contract_id = %s
          AND completion_notified_at IS NULL
        RETURNING contract_id;
    """, (contract_id,), fetchone=True)
    return row is not None


def get_recent_signers(user_id, limit=50):
    """People this user has sent contracts to, most recent first."""
    rows = execute_query("""
        SELECT name, mail
        FROM (
            SELECT DISTINCT ON (lower(s.signer_mail))
                   s.signer_name AS name,
                   s.signer_mail AS mail,
                   s.created_at
            FROM contract_signers s
            JOIN contracts c ON c.contract_id = s.contract_id
            WHERE c.user_id = %s
            ORDER BY lower(s.signer_mail), s.created_at DESC
        ) latest
        ORDER BY created_at DESC
        LIMIT %s;
    """, (user_id, limit), fetchall=True) or []

    return [{"name": name, "mail": mail} for name, mail in rows]


# --------------------------------------------------
# DASHBOARD FOLDERS
# --------------------------------------------------

FOLDER_NAME_MAX = 80


def ensure_folder_schema():
    """
    Idempotent migration, run at app start: per-user folders for organising
    contracts on the dashboard. A contract is in at most one folder;
    deleting a folder moves its contracts back to "Unfiled" (SET NULL).
    """
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                for statement in (
                    """
                    CREATE TABLE IF NOT EXISTS contract_folders (
                        folder_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                        user_id INT NOT NULL
                            REFERENCES users(user_id)
                            ON DELETE CASCADE,
                        name TEXT NOT NULL,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    )
                    """,
                    """
                    CREATE UNIQUE INDEX IF NOT EXISTS idx_contract_folders_user_name
                    ON contract_folders(user_id, lower(name))
                    """,
                    """
                    ALTER TABLE contracts
                    ADD COLUMN IF NOT EXISTS folder_id BIGINT
                        REFERENCES contract_folders(folder_id)
                        ON DELETE SET NULL
                    """,
                    """
                    CREATE INDEX IF NOT EXISTS idx_contracts_folder
                    ON contracts(folder_id)
                    """,
                ):
                    cursor.execute(statement)


def _folder_dict(row):
    folder_id, name, created_at = row
    return {
        "folder_id": folder_id,
        "name": name,
        "created_at": created_at.isoformat() if created_at else None,
    }


def get_folders(user_id):
    rows = execute_query("""
        SELECT folder_id, name, created_at
        FROM contract_folders
        WHERE user_id = %s
        ORDER BY lower(name)
    """, (user_id,), fetchall=True) or []
    return [_folder_dict(row) for row in rows]


def create_folder(user_id, name):
    """Raises psycopg2.errors.UniqueViolation if the name is taken."""
    row = execute_query("""
        INSERT INTO contract_folders (user_id, name)
        VALUES (%s, %s)
        RETURNING folder_id, name, created_at
    """, (user_id, name), fetchone=True)
    return _folder_dict(row)


def rename_folder(user_id, folder_id, name):
    """None when the folder does not belong to the user."""
    row = execute_query("""
        UPDATE contract_folders
        SET name = %s
        WHERE folder_id = %s AND user_id = %s
        RETURNING folder_id, name, created_at
    """, (name, folder_id, user_id), fetchone=True)
    return _folder_dict(row) if row else None


def delete_folder(user_id, folder_id):
    """Its contracts become unfiled. False when not found."""
    row = execute_query("""
        DELETE FROM contract_folders
        WHERE folder_id = %s AND user_id = %s
        RETURNING folder_id
    """, (folder_id, user_id), fetchone=True)
    return row is not None


def move_contracts_to_folder(user_id, contract_ids, folder_id):
    """
    Move the user's contracts into folder_id (None = unfiled). The folder
    must belong to the same user. Returns the number of contracts moved,
    or None when the folder was not found.
    """
    if folder_id is not None:
        owner = execute_query(
            "SELECT 1 FROM contract_folders WHERE folder_id = %s AND user_id = %s",
            (folder_id, user_id),
            fetchone=True,
        )
        if not owner:
            return None

    rows = execute_query("""
        UPDATE contracts
        SET folder_id = %s
        WHERE user_id = %s AND contract_id = ANY(%s)
        RETURNING contract_id
    """, (folder_id, user_id, list(contract_ids)), fetchall=True) or []
    return len(rows)


def get_contract_signer_mails(contract_id):
    """[(signer_id, signer_mail, status, signed_at)] in signing order."""
    return execute_query("""
        SELECT signer_id, signer_mail, status, signed_at
        FROM contract_signers
        WHERE contract_id = %s
        ORDER BY position ASC
    """, (contract_id,), fetchall=True) or []



# --------------------------------------------------
# SIGNING LINKS (signer page /sign/<token>)
# --------------------------------------------------

def ensure_signing_link_schema():
    """Idempotent migration, run at app start: signer links + password."""
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                for statement in (
                    # Optional password the signer must enter on the signing page.
                    "ALTER TABLE contracts ADD COLUMN IF NOT EXISTS signer_password_hash TEXT",
                    # SHA-256 of the signer's link token (the token itself is never stored).
                    "ALTER TABLE contract_signers ADD COLUMN IF NOT EXISTS link_token_hash TEXT",
                    "ALTER TABLE contract_signers ADD COLUMN IF NOT EXISTS link_opened_at TIMESTAMPTZ",
                    "ALTER TABLE contract_signers ADD COLUMN IF NOT EXISTS link_failed_attempts INT NOT NULL DEFAULT 0",
                    "ALTER TABLE contract_signers ADD COLUMN IF NOT EXISTS link_locked_until TIMESTAMPTZ",
                    # SIGNITS signing URL, so the page can send the signer on to MitID.
                    "ALTER TABLE contract_signers ADD COLUMN IF NOT EXISTS eid_sign_url TEXT",
                    "CREATE UNIQUE INDEX IF NOT EXISTS idx_signers_link_token ON contract_signers(link_token_hash)",
                    # Links expire (signer_links.SIGN_LINK_DAYS after the last mail).
                    # A link renewed after it expired gets a new version, so the
                    # old token stops working for good.
                    "ALTER TABLE contract_signers ADD COLUMN IF NOT EXISTS link_version INT NOT NULL DEFAULT 0",
                    "ALTER TABLE contract_signers ADD COLUMN IF NOT EXISTS link_expires_at TIMESTAMPTZ",
                    # Links mailed before expiry existed: give them a full period from now.
                    """
                    UPDATE contract_signers
                    SET link_expires_at = NOW() + INTERVAL '14 days'
                    WHERE link_token_hash IS NOT NULL AND link_expires_at IS NULL
                    """,
                ):
                    cursor.execute(statement)


def get_signer_id_by_link_hash(token_hash):
    row = execute_query(
        "SELECT signer_id FROM contract_signers WHERE link_token_hash = %s;",
        (token_hash,),
        fetchone=True,
    )
    return row[0] if row else None


def record_failed_link_password(signer_id, max_attempts, lock_seconds):
    """
    Count a wrong password; lock the link after max_attempts in a row.
    Returns True if the link is locked now (this attempt locked it).
    """
    row = execute_query("""
        WITH current AS (
            SELECT signer_id,
                   CASE WHEN link_locked_until IS NOT NULL AND link_locked_until <= NOW()
                        THEN 0 ELSE link_failed_attempts END AS attempts
            FROM contract_signers
            WHERE signer_id = %s
            FOR UPDATE
        )
        UPDATE contract_signers s
        SET link_failed_attempts = current.attempts + 1,
            link_locked_until = CASE
                WHEN current.attempts + 1 >= %s
                THEN NOW() + make_interval(secs => %s)
                WHEN s.link_locked_until <= NOW() THEN NULL
                ELSE s.link_locked_until
            END
        FROM current
        WHERE s.signer_id = current.signer_id
        RETURNING s.link_locked_until > NOW();
    """, (signer_id, max_attempts, lock_seconds), fetchone=True)
    return bool(row and row[0])


def reset_link_password_attempts(signer_id):
    execute_query("""
        UPDATE contract_signers
        SET link_failed_attempts = 0, link_locked_until = NULL
        WHERE signer_id = %s;
    """, (signer_id,))



# --------------------------------------------------
# SECURITY: unique e-mail + revocable sessions
# --------------------------------------------------

# --------------------------------------------------
# PASSWORD RESET
# --------------------------------------------------

def ensure_password_reset_schema():
    """Idempotent migration, run at app start: one-time reset tokens (hash only)."""
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                cursor.execute("""
                    CREATE TABLE IF NOT EXISTS password_reset_tokens (
                        token_hash TEXT PRIMARY KEY,
                        user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
                        expires_at TIMESTAMPTZ NOT NULL,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    );
                """)


def create_password_reset(user_id, token_hash, minutes):
    """Store a new reset token; older unused tokens of the user stop working."""
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    "DELETE FROM password_reset_tokens WHERE user_id = %s OR expires_at < NOW();",
                    (user_id,),
                )
                cursor.execute(
                    """
                    INSERT INTO password_reset_tokens (token_hash, user_id, expires_at)
                    VALUES (%s, %s, NOW() + make_interval(mins => %s));
                    """,
                    (token_hash, user_id, minutes),
                )


def consume_password_reset(token_hash, new_password_hash):
    """
    Use a reset token once: set the new password, sign out every session
    (session_version) and delete the user's tokens. Returns the user_id, or
    None if the token is unknown or expired.
    """
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    """
                    DELETE FROM password_reset_tokens
                    WHERE token_hash = %s AND expires_at > NOW()
                    RETURNING user_id;
                    """,
                    (token_hash,),
                )
                row = cursor.fetchone()
                if not row:
                    return None
                user_id = row[0]
                cursor.execute(
                    """
                    UPDATE users
                    SET password_hash = %s, session_version = session_version + 1
                    WHERE user_id = %s;
                    """,
                    (new_password_hash, user_id),
                )
                cursor.execute("DELETE FROM password_reset_tokens WHERE user_id = %s;", (user_id,))
                return user_id


def ensure_legal_schema():
    """Idempotent migration, run at app start: Terms / DPA acceptance per user."""
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                cursor.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_version TEXT;")
                cursor.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ;")
                cursor.execute("ALTER TABLE contracts ADD COLUMN IF NOT EXISTS terms_version TEXT;")


# Contract statuses after which nothing more happens (no mails, no SIGNITS).
FINAL_CONTRACT_STATUSES = ("completed", "signed", "declined", "cancelled", "failed")


def delete_user_account(user_id):
    """
    GDPR erasure: delete the user and, through ON DELETE CASCADE, their
    folders, contracts, signers, access tokens and encrypted PDFs. Refuses
    (returns False) while one of their contracts is still being signed, so
    no worker acts on rows that disappear. Signed contracts archived at
    SIGNITS are not touched here.
    """
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    "SELECT 1 FROM users WHERE user_id = %s FOR UPDATE;", (user_id,)
                )
                cursor.execute(
                    "SELECT COUNT(*) FROM contracts WHERE user_id = %s AND status <> ALL(%s);",
                    (user_id, list(FINAL_CONTRACT_STATUSES)),
                )
                if cursor.fetchone()[0]:
                    return False
                cursor.execute("DELETE FROM users WHERE user_id = %s;", (user_id,))
                return True


def purge_finished_guest_contracts(months=12):
    """
    Storage limitation (GDPR art. 5(1)(e)): guest contracts (no account, so
    nobody can delete them) are removed 12 months after they finished, with
    their signers, tokens and PDFs (ON DELETE CASCADE). Stated in the
    Privacy Policy (src/legal/content.js). Returns how many were deleted.
    """
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    """
                    DELETE FROM contracts
                    WHERE user_id IS NULL
                      AND status = ANY(%s)
                      AND updated_at < NOW() - make_interval(months => %s);
                    """,
                    (list(FINAL_CONTRACT_STATUSES), months),
                )
                return cursor.rowcount


def ensure_security_schema():
    """Idempotent migration, run at app start."""
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                # Bumped on logout / password or e-mail change: old session
                # and remember-me cookies stop working (auth_routes.load_user).
                cursor.execute(
                    "ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version INT NOT NULL DEFAULT 0"
                )
    # Separate transaction: fails (and is only reported) if duplicates exist.
    with closing(get_connection()) as conn:
        with conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    "CREATE UNIQUE INDEX IF NOT EXISTS users_mail_lower ON users (lower(mail))"
                )
