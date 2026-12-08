#!/usr/bin/env bash
# A complete, isolated copy of the app for end-to-end tests. Runs beside the
# live demo without touching it:
#
#                 live demo                 test stack
#   database      pdf_reader, schema public pdf_reader, schema e2e_test (recreated!)
#   redis         db 0                      db 1
#   API           127.0.0.1:5000            127.0.0.1:5001
#   site          127.0.0.1:5177 (dist/)    127.0.0.1:5178 (dist-test/)
#   mail          Brevo (real)              mock inbox  http://127.0.0.1:5090/mail
#   eID           SIGNITS                   mock SIGNITS (Sign/Decline buttons)
#
#   testing/start-test-stack.sh   (re)create the test DB, build, start
#   testing/stop-test-stack.sh    stop it
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOGS="$ROOT/testing/.test-logs"
mkdir -p "$LOGS"

if [ -s "$LOGS/pids" ]; then
  echo "Test stack already running. Run testing/stop-test-stack.sh first."
  exit 1
fi

start() {
  local name="$1"; shift
  nohup "$@" > "$LOGS/$name.log" 2>&1 &
  echo "$! $name" >> "$LOGS/pids"
}

# Real secrets for things that stay real (DB password, encryption key,
# Gemini for the LLM check); everything external is pointed at the mocks.
set -a
. "$ROOT/backend/.env"
DB_OPTIONS="-c search_path=e2e_test"
# Never disconnect the live app from the shared database.
INIT_DB_TERMINATE_OTHERS=false
REDIS_URL=redis://localhost:6379/1
BREVO_API_URL=http://127.0.0.1:5090/brevo/v3/smtp/email
BREVO_API_KEY=mock-brevo-key
SIGNITS_BASE_URL=http://127.0.0.1:5090/signits
SIGNITS_API_KEY=mock-signits-key
FRONTEND_BASE_URL=http://localhost:5178
COOKIE_SECURE=false
# 1 "day" = 30 s, so reminders can be tested.
REMINDER_DAY_SECONDS=30
set +a

# Fresh test schema (only e2e_test is dropped; the live tables are in public).
python3 "$ROOT/testing/reset_test_schema.py"
(cd "$ROOT/backend" && INIT_DB_RESET=true python3 init_database.py > "$LOGS/init_db.log" 2>&1)

start mock python3 "$ROOT/testing/mock_services.py" 5090

cd "$ROOT/backend"
start api gunicorn --workers 2 --bind 127.0.0.1:5001 --timeout 120 \
  --control-socket "$LOGS/gunicorn.ctl" app:app
start worker celery -A celery_app.celery worker --loglevel=info --pool=threads \
  --concurrency=4 --hostname "test@%h"
start beat celery -A celery_app.celery beat --loglevel=info --schedule "$LOGS/celerybeat-schedule"

cd "$ROOT"
npx vite build --outDir dist-test --emptyOutDir > "$LOGS/build.log" 2>&1
start web env DEMO_DIST="$ROOT/dist-test" DEMO_API_PORT=5001 node "$ROOT/deploy/demo-server.mjs" 5178

sleep 4
echo "Site:      http://localhost:5178"
echo "API:       http://127.0.0.1:5001"
echo "Mailbox:   http://127.0.0.1:5090/mail"
echo "SIGNITS:   http://127.0.0.1:5090/signits/mock/contracts"
echo "Logs:      $LOGS"
