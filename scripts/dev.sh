#!/bin/bash
# Starts the whole stack in one terminal, in development or production mode.
#
#            development (default)              production
#   redis    Redis (skipped if one is already running on the port)
#   vite     npm run dev (hot reload)           vite build, then vite preview
#   flask    python3 app.py (debug, reloader)   gunicorn, no debug
#   worker   Celery worker, restarted by        Celery worker
#            watchfiles on .py changes
#   beat     Celery beat (dispatches due signers every 10s)
#
# In both modes the frontend proxies /api to Flask on 127.0.0.1:$FLASK_PORT.
#
# Usage:  ./scripts/dev.sh          development   (npm run dev:all)
#         ./scripts/dev.sh prod     production    (npm run prod:all)
# Stop:   Ctrl-C stops everything.
#
# Override with env vars: REDIS_DIR, REDIS_PORT, PYTHON,
#   and in production: FLASK_PORT (5000), WEB_WORKERS (2), FRONTEND_PORT (4173).

set -u

case "${1:-dev}" in
  dev|development) MODE=dev ;;
  prod|production) MODE=prod ;;
  *)
    echo "usage: $0 [dev|prod]" >&2
    exit 2
    ;;
esac

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BACKEND="$ROOT/backend"
REDIS_DIR="${REDIS_DIR:-$HOME/redis-stable}"
REDIS_PORT="${REDIS_PORT:-6379}"
PYTHON="${PYTHON:-python3}"
FLASK_PORT="${FLASK_PORT:-5000}"
WEB_WORKERS="${WEB_WORKERS:-2}"
FRONTEND_PORT="${FRONTEND_PORT:-4173}"

REDIS_SERVER="$REDIS_DIR/src/redis-server"
REDIS_CLI="$REDIS_DIR/src/redis-cli"

# --------------------------------------------------
# Helpers
# --------------------------------------------------

# Prefix every output line with a coloured service name.
# Args: name, colour code, then the command to run.
run() {
  local name="$1" colour="$2"
  shift 2
  local label
  label="$(printf '\033[%sm%-6s\033[0m │' "$colour" "$name")"

  (
    "$@" 2>&1 | while IFS= read -r line; do
      printf '%s %s\n' "$label" "$line"
    done
  ) &
}

log() {
  printf '\033[1m%-6s\033[0m │ %s\n' "$MODE" "$1"
}

redis_up() {
  "$REDIS_CLI" -p "$REDIS_PORT" ping >/dev/null 2>&1
}

# Stop every process started by this script (they share its process group).
cleanup() {
  trap - INT TERM EXIT
  echo
  log "stopping all services..."
  kill 0 2>/dev/null
  wait 2>/dev/null
  log "stopped."
}
trap cleanup INT TERM EXIT

# --------------------------------------------------
# Checks
# --------------------------------------------------

missing=0
tools=(npm "$PYTHON" celery)
[ "$MODE" = dev ] && tools+=(watchfiles)
for tool in "${tools[@]}"; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    log "missing: $tool"
    missing=1
  fi
done
if [ "$MODE" = prod ] && ! "$PYTHON" -c "import gunicorn" >/dev/null 2>&1; then
  log "missing: gunicorn (install with: $PYTHON -m pip install gunicorn)"
  missing=1
fi
if [ ! -x "$REDIS_SERVER" ]; then
  log "missing: $REDIS_SERVER (set REDIS_DIR)"
  missing=1
fi
if [ "$missing" -ne 0 ]; then
  trap - INT TERM EXIT
  exit 1
fi

# --------------------------------------------------
# Redis (broker / result backend for Celery)
# --------------------------------------------------

if redis_up; then
  log "redis already running on port $REDIS_PORT, using it."
else
  run redis 31 "$REDIS_SERVER" --port "$REDIS_PORT"

  for _ in $(seq 1 50); do
    redis_up && break
    sleep 0.1
  done

  if ! redis_up; then
    log "redis did not start on port $REDIS_PORT."
    exit 1
  fi
  log "redis is up."
fi

# --------------------------------------------------
# App services
# --------------------------------------------------

# FORKED_BY_MULTIPROCESSING=1 makes every pool process run Celery's
# initializer. Without it the prefork pool can start uninitialized processes
# and every task fails with "not enough values to unpack (expected 3, got 0)".
export FORKED_BY_MULTIPROCESSING=1

if [ "$MODE" = dev ]; then
  cd "$ROOT" || exit 1
  run vite 36 npm run dev

  cd "$BACKEND" || exit 1
  run flask 32 "$PYTHON" app.py

  # Restart the worker whenever a backend .py file changes (tasks are
  # imported once at worker start, so code changes need a restart).
  run worker 33 watchfiles --filter python \
    "celery -A celery_app.celery worker --loglevel=info" \
    "$BACKEND"
else
  # Build first, so a broken build stops the script before anything serves.
  cd "$ROOT" || exit 1
  log "building frontend..."
  if ! npm run build; then
    log "frontend build failed."
    exit 1
  fi

  # vite preview serves dist/ and reuses server.proxy, so /api still
  # reaches Flask on the same origin.
  run vite 36 npx vite preview --host 127.0.0.1 --port "$FRONTEND_PORT" --strictPort

  cd "$BACKEND" || exit 1
  run flask 32 "$PYTHON" -m gunicorn app:app \
    --bind "127.0.0.1:$FLASK_PORT" \
    --workers "$WEB_WORKERS" \
    --access-logfile - \
    --error-logfile -

  run worker 33 celery -A celery_app.celery worker --loglevel=info
fi

run beat 35 celery -A celery_app.celery beat --loglevel=info

if [ "$MODE" = prod ]; then
  log "frontend: http://127.0.0.1:$FRONTEND_PORT"
fi
log "all services started. Press Ctrl-C to stop."

wait
