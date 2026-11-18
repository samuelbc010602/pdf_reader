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

                    c.title,
                    c.sender_name,
                    c.sender_mail,
                    c.sign_method,
                    c.ordering_matters,
                    c.pdf_path,
                    c.signSamePdf,
                    c.waitForPdfApproval,
                    c.signits_contract_id,
                    c.llm_check,
                    c.llm_signing_prompt,
                    c.sanity_check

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
        "llm_check"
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

                        WHERE c.status NOT IN ('completed', 'declined', 'failed')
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
        "llm_check"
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
        
        