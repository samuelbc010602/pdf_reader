#!/usr/bin/env bash
# Share the app from this Mac through public tunnels.
#   deploy/start-demo.sh      start everything, print the links and login
#   deploy/stop-demo.sh       stop everything
#
# Two links to the same site:
#   - Cloudflare quick tunnel (fast; *.trycloudflare.com, a NEW address
#     every time the tunnel starts)
#   - ngrok static domain (slower, but the address never changes)
#
# Safe for exposure: the API runs under gunicorn (no Flask debugger) and the
# frontend is the production build served by deploy/demo-server.mjs. The dev
# server is never exposed: it would serve raw project files. The site is
# public unless .demo-login exists (one line "username:password").
#
# Every service is restarted automatically if it exits. The Mac must stay
# awake and online (caffeinate is started too).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOGS="$ROOT/.demo-logs"
PORT=5177
METRICS=127.0.0.1:20241
NGROK_URL="${NGROK_URL:-https://mumbling-lethargy-landline.ngrok-free.dev}"
REDIS_SERVER="${REDIS_SERVER:-$HOME/redis-stable/src/redis-server}"
mkdir -p "$LOGS"

if [ -s "$LOGS/pids" ]; then
  echo "Already running (see $LOGS/pids). Run deploy/stop-demo.sh first."
  exit 1
fi

# start NAME COMMAND...: run COMMAND, restart it whenever it exits.
start() {
  local name="$1"; shift
  : > "$LOGS/$name.log"
  nohup bash -c 'while true; do "$@"; code=$?; echo "[keepalive $(date +%T)] exited with $code, restarting in 3s"; sleep 3; done' \
    keepalive "$@" >> "$LOGS/$name.log" 2>&1 &
  echo "$! $name" >> "$LOGS/pids"
}

# Optional login: if .demo-login exists ("username:password"), the site asks
# for it; without the file the site is public.
DEMO_LOGIN=""
[ -s "$ROOT/.demo-login" ] && DEMO_LOGIN="$(cat "$ROOT/.demo-login")"

# Backend env (secrets) for Flask/Celery.
set -a; . "$ROOT/backend/.env"; set +a

if ! nc -z localhost 6379 2>/dev/null; then
  start redis "$REDIS_SERVER"
fi

cd "$ROOT/backend"
start api gunicorn --workers 2 --bind 127.0.0.1:5000 --timeout 120 app:app
# Threads pool: Celery's default prefork pool fails on macOS when started
# in the background ("not enough values to unpack" for every task).
start worker celery -A celery_app.celery worker --loglevel=info --pool=threads --concurrency=4
start beat celery -A celery_app.celery beat --loglevel=info

cd "$ROOT"
npm run build > "$LOGS/build.log" 2>&1
start web env DEMO_LOGIN="$DEMO_LOGIN" node "$ROOT/deploy/demo-server.mjs" "$PORT"
start caffeinate caffeinate -dis
start tunnel cloudflared tunnel --url "http://127.0.0.1:$PORT" --no-autoupdate --metrics "$METRICS"
start ngrok ngrok http "$PORT" --url "$NGROK_URL" --log stdout

# Wait for cloudflared to print its public URL (the latest one wins after a restart).
URL=""
for _ in $(seq 1 40); do
  URL="$(grep -aoE 'https://[a-z0-9-]+\.trycloudflare\.com' "$LOGS/tunnel.log" | tail -1 || true)"
  [ -n "$URL" ] && break
  sleep 1
done

echo "Link (fast):     ${URL:-cloudflared did not start, see $LOGS/tunnel.log}"
echo "Link (backup):   $NGROK_URL"
if [ -n "$DEMO_LOGIN" ]; then
  echo "Username:        ${DEMO_LOGIN%%:*}"
  echo "Password:        ${DEMO_LOGIN#*:}"
else
  echo "Login:           none (public)"
fi
echo "Logs:            $LOGS"
