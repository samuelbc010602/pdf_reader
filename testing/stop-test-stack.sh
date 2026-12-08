#!/usr/bin/env bash
# Stop the test stack: only processes listed in its pids file, and only if
# their command line still points at this repo or the test worker (after a
# reboot old PIDs can belong to unrelated programs).
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PIDS="$ROOT/testing/.test-logs/pids"
[ -s "$PIDS" ] || { echo "Nothing to stop."; exit 0; }
while read -r pid name; do
  cmd="$(ps -p "$pid" -o command= 2>/dev/null || true)"
  case "$cmd" in
    *"$ROOT"*|*"test@"*) kill "$pid" 2>/dev/null && echo "stopped $name" ;;
    *) echo "skipped $name (pid $pid is gone or not ours)" ;;
  esac
done < "$PIDS"
rm -f "$PIDS"
