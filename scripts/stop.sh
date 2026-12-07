#!/usr/bin/env bash
# Stop the backend and frontend started by scripts/start.sh.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_DIR="$ROOT/.run"
BACKEND_PORT="${BACKEND_PORT:-8000}"
FRONTEND_PORT="${FRONTEND_PORT:-5173}"

# All descendants of a PID, deepest first. npm doesn't forward signals to the dev server it
# spawns, and uvicorn --reload runs the app in a child process, so stopping only the PID we
# started would leave the real servers running.
descendants() {
  local child
  for child in $(pgrep -P "$1" 2>/dev/null || true); do
    descendants "$child"
    echo "$child"
  done
}

# stop_service NAME PATTERN: stop the process tree in .run/NAME.pid, provided its command
# still matches PATTERN (guards against a stale PID that now belongs to something else).
stop_service() {
  local name=$1 pattern=$2 pidfile="$RUN_DIR/$1.pid" pid pids alive p
  if [ ! -f "$pidfile" ]; then
    echo "$name: not running"
    return
  fi
  pid=$(cat "$pidfile")
  if ! kill -0 "$pid" 2>/dev/null || ! ps -p "$pid" -o command= | grep -qE "$pattern"; then
    rm -f "$pidfile"
    echo "$name: not running (removed stale PID file)"
    return
  fi

  pids="$(descendants "$pid" | tr '\n' ' ')$pid"
  kill -TERM $pids 2>/dev/null || true
  for _ in $(seq 1 20); do  # up to 10 s for a clean shutdown
    alive=""
    for p in $pids; do
      if kill -0 "$p" 2>/dev/null; then alive="$alive $p"; fi
    done
    [ -z "$alive" ] && break
    sleep 0.5
  done
  if [ -n "$alive" ]; then
    kill -KILL $alive 2>/dev/null || true
  fi
  rm -f "$pidfile"
  echo "$name: stopped"
}

stop_service frontend 'npm|node|webpack'
stop_service backend 'uvicorn|python'

# Anything still on the ports wasn't started by start.sh, so report it rather than kill it.
for port in "$BACKEND_PORT" "$FRONTEND_PORT"; do
  pids=$(lsof -ti "tcp:$port" -sTCP:LISTEN 2>/dev/null | paste -sd ' ' - || true)
  if [ -n "$pids" ]; then
    echo "Note: port $port is still in use by PID $pids (not started by start.sh; kill $pids to free it)." >&2
  fi
done
