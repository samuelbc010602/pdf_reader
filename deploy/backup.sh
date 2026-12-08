#!/bin/sh
# Encrypted database backups (runs in the "backup" service, docker-compose.yml).
#
#   backup.sh          every 24 hours, forever
#   backup.sh --once   one backup now
#
# Each backup: pg_dump -> gzip -> AES-256 (openssl, key BACKUP_ENCRYPTION_KEY)
# into $BACKUP_DIR (./backups on the server). Files older than
# BACKUP_RETENTION_DAYS (default 30, as stated in the Privacy Policy) are
# deleted. The PDFs inside are already encrypted with DOCUMENT_ENCRYPTION_KEY;
# keep BOTH keys outside the server, or the backups cannot be used.
set -eu

: "${BACKUP_ENCRYPTION_KEY:?BACKUP_ENCRYPTION_KEY is not set}"
DIR="${BACKUP_DIR:-/backups}"
DAYS="${BACKUP_RETENTION_DAYS:-30}"
mkdir -p "$DIR"

backup_once() {
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  final="$DIR/pdf_reader-$stamp.sql.gz.enc"
  plain="$DIR/.dump-$stamp.sql"

  # Dump to a file first: a failing pg_dump must not produce a "backup".
  PGPASSWORD="$DB_PASSWORD" pg_dump \
    -h "${DB_HOST:-db}" -p "${DB_PORT:-5432}" -U "${DB_USER:-eidasign}" -d "${DB_NAME:-pdf_reader}" \
    --no-owner --no-privileges -f "$plain"

  gzip -9 -c "$plain" \
    | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_ENCRYPTION_KEY -out "$final.tmp"
  rm -f "$plain"
  mv "$final.tmp" "$final"

  find "$DIR" -name 'pdf_reader-*.sql.gz.enc' -mtime +"$DAYS" -delete
  echo "backup written: $final ($(du -h "$final" | cut -f1))"
}

cleanup() { rm -f "$DIR"/.dump-*.sql "$DIR"/*.tmp; }
trap cleanup EXIT

if [ "${1:-}" = "--once" ]; then
  backup_once
  exit 0
fi

while true; do
  backup_once || { echo "BACKUP FAILED" >&2; cleanup; }
  sleep 86400
done
