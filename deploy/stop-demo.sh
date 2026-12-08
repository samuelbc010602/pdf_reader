#!/usr/bin/env bash
# Stop everything deploy/start-demo.sh started. Only the processes listed in
# .demo-logs/pids are touched (never other tunnels or apps on this Mac), and
# only if they still are our keepalive loops: after a reboot the old PIDs can
# belong to unrelated programs.
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PIDS="$ROOT/.demo-logs/pids"
[ -s "$PIDS" ] || { echo "Nothing to stop."; exit 0; }
while read -r pid name; do
  if ! ps -p "$pid" -o command= 2>/dev/null | grep -q "keepalive"; then
    echo "skipped $name (pid $pid is gone or not ours)"
    continue
  fi
  # Stop the loop first so it cannot restart its service, then the service.
  children="$(pgrep -P "$pid" || true)"
  kill "$pid" 2>/dev/null
  [ -n "$children" ] && kill $children 2>/dev/null
  echo "stopped $name"
done < "$PIDS"
rm -f "$PIDS"
