"""Drop and recreate the e2e_test schema (the live tables are in public)."""
import os

import psycopg2

conn = psycopg2.connect(
    dbname="pdf_reader",
    user=os.getenv("DB_USER", "samuel_cadell"),
    password=os.environ["DB_PASSWORD"],
    host="localhost",
    port=5433,
)
conn.autocommit = True
with conn.cursor() as cur:
    cur.execute("DROP SCHEMA IF EXISTS e2e_test CASCADE")
    cur.execute("CREATE SCHEMA e2e_test")
conn.close()
print("schema e2e_test recreated")
