#!/usr/bin/env bash
# Copy the app to the server and (re)start it.
#   deploy/deploy.sh ubuntu@<server-ip>
# The server keeps its own ~/eidasign/.env (never overwritten from here).
set -euo pipefail

HOST="${1:?usage: deploy/deploy.sh user@server}"
cd "$(dirname "$0")/.."

rsync -az --delete --exclude-from=deploy/rsync-exclude.txt ./ "$HOST:eidasign/"
ssh "$HOST" 'cd ~/eidasign && docker compose up -d --build && docker compose ps'
