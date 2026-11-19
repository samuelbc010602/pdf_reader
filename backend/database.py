import os
from contextlib import closing

import psycopg2
from psycopg2.extras import RealDictCursor
from werkzeug.security import generate_password_hash
from contextlib import closing

def get_connection():
    return psycopg2.connect(
        dbname="pdf_reader",
        user="samuel_cadell",
        password=os.environ["DB_PASSWORD"],
        host="localhost",
        port=5433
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
                
                if waitForPdfApproval:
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
                                ordering_matters
                            )
                            VALUES (%s, %s, %s, %s, %s, %s)
                            RETURNING signer_id;
                        """, (
                            contract_id,
                            position,
                            signer["name"],
                            signer["mail"],
                            mail_reference,
                            ordering_matters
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
                    c.app_base_url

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
    print("updated contract_signers with", values)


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
                            'awaiting_user_confirmation'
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
    execute_query("""
        UPDATE contracts
        SET past_contracts = CASE
                WHEN %s THEN array_append(
                    COALESCE(past_contracts, ARRAY[]::text[]),
                    %s
                )
                WHEN signits_contract_id IS NOT NULL
                     AND signits_contract_id != 'NO_ID'
                THEN array_append(
                    COALESCE(past_contracts, ARRAY[]::text[]),
                    signits_contract_id
                )
                ELSE COALESCE(past_contracts, ARRAY[]::text[])
            END,
            signits_contract_id = %s,
            updated_at = NOW()
        WHERE contract_id = %s;
    """, (
        add_to_past_contracts,
        signits_contract_id,
        signits_contract_id,
        contract_id,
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

    print("updated contracts with", values)
    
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


def transition_signer_status(signer_id, from_statuses, to_status):
    """
    Atomically move a signer from one of `from_statuses` to `to_status`.
    Returns True if this call made the change (guards against double clicks
    and the beat worker picking the signer up at the same time).
    """
    row = execute_query("""
        UPDATE contract_signers
        SET status = %s,
            next_check_at = NULL,
            error = NULL,
            updated_at = NOW()
        WHERE signer_id = %s
          AND status = ANY(%s)
        RETURNING signer_id;
    """, (to_status, signer_id, list(from_statuses)), fetchone=True)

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
