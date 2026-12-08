#!/usr/bin/env bash
# Check that the shared demo links answer from the internet.
#   deploy/check-demo.sh
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOGS="$ROOT/.demo-logs"
NGROK_URL="${NGROK_URL:-https://mumbling-lethargy-landline.ngrok-free.dev}"
FAST_URL="$(grep -aoE 'https://[a-z0-9-]+\.trycloudflare\.com' "$LOGS/tunnel.log" 2>/dev/null | tail -1)"

check() { # label, url
  local code
  code="$(curl -s -o /dev/null -m 20 -w '%{http_code}' -H 'ngrok-skip-browser-warning: 1' "$2/api/csrf")"
  if [ "$code" = "200" ]; then
    echo "OK    $1  $2"
  else
    echo "DEAD  $1  $2  (HTTP $code)"
  fi
}

check "fast link  " "${FAST_URL:-https://no-cloudflare-url-found}"
check "backup link" "$NGROK_URL"
echo
echo "If the fast link is DEAD: deploy/stop-demo.sh && deploy/start-demo.sh"
echo "prints a NEW fast link (update portfolio-links.txt); the backup link stays the same."
