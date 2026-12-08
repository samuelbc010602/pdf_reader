#!/bin/sh
# Restore an encrypted backup made by backup.sh into a database.
#
#   restore.sh <backup file> <target database>
#
# The target database must exist and be empty. Run inside the backup
# service so the tools and keys are there, e.g. a restore test:
#
#   docker compose exec backup sh -c 'PGPASSWORD="$DB_PASSWORD" createdb -h db -U eidasign restore_test'
#   docker compose exec backup /restore.sh /backups/pdf_reader-<time>.sql.gz.enc restore_test
#
# A real restore (see deploy/README.md): stop backend/worker/beat, drop and
# recreate pdf_reader, restore into it, start them again.
set -eu

FILE="${1:?usage: restore.sh <backup file> <target database>}"
TARGET="${2:?usage: restore.sh <backup file> <target database>}"
: "${BACKUP_ENCRYPTION_KEY:?BACKUP_ENCRYPTION_KEY is not set}"

openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_ENCRYPTION_KEY -in "$FILE" \
  | gunzip \
  | PGPASSWORD="$DB_PASSWORD" psql -v ON_ERROR_STOP=1 -q \
      -h "${DB_HOST:-db}" -p "${DB_PORT:-5432}" -U "${DB_USER:-eidasign}" -d "$TARGET"

echo "restored $FILE into $TARGET"
