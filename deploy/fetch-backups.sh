#!/usr/bin/env bash
# Copy the server's encrypted backups to this computer (an off-server copy).
#
#   deploy/fetch-backups.sh user@server [local folder]
#
# Only new files are copied; nothing is deleted locally. The files are
# encrypted with BACKUP_ENCRYPTION_KEY, so they are safe to keep here.
set -euo pipefail
HOST="${1:?usage: deploy/fetch-backups.sh user@server [local folder]}"
DEST="${2:-$HOME/eidasign-backups}"
mkdir -p "$DEST"
rsync -az --ignore-existing "$HOST:eidasign/backups/" "$DEST/"
echo "Backups in $DEST:"
ls -1t "$DEST" | head -5
