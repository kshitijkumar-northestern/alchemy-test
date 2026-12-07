#!/usr/bin/env bash
# Start the Alchemy backend (FastAPI) and frontend (webpack dev server) in the background.
# Logs and PID files go to .run/; stop both with scripts/stop.sh.
#
# Optional environment:
#   BACKEND_PORT     backend port (default 8000)
#   FRONTEND_PORT    dev server port (default 5173)
#   STARTUP_TIMEOUT  seconds to wait for each service (default 120; the backend loads an
#                    embedding model on startup, so its first start can take a while)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_DIR="$ROOT/.run"
BACKEND_PORT="${BACKEND_PORT:-8000}"
FRONTEND_PORT="${FRONTEND_PORT:-5173}"
STARTUP_TIMEOUT="${STARTUP_TIMEOUT:-120}"

listener_pids() { lsof -ti "tcp:$1" -sTCP:LISTEN 2>/dev/null | paste -sd ' ' - || true; }

# Prefer a virtualenv in server/ or the repo root, else whatever Python is on PATH.
find_python() {
  local py
  for py in "$ROOT/server/.venv/bin/python" "$ROOT/.venv/bin/python"; do
    if [ -x "$py" ]; then echo "$py"; return; fi
  done
  command -v python3 || command -v python || true
}

# wait_for NAME URL PID LOG: poll URL until it answers, failing early if PID exits.
wait_for() {
  local name=$1 url=$2 pid=$3 log=$4 start=$SECONDS
  printf 'Waiting for %s ' "$name"
  until curl -sf -o /dev/null --max-time 5 "$url"; do
    if ! kill -0 "$pid" 2>/dev/null; then
      printf '\n%s exited during startup. Last lines of %s:\n' "$name" "${log#"$ROOT"/}" >&2
      tail -n 20 "$log" >&2
      return 1
    fi
    if [ $((SECONDS - start)) -ge "$STARTUP_TIMEOUT" ]; then
      printf '\n%s did not respond within %ss; see %s\n' "$name" "$STARTUP_TIMEOUT" "${log#"$ROOT"/}" >&2
      return 1
    fi
    printf '.'
    sleep 1
  done
  printf ' ready (%ss)\n' $((SECONDS - start))
}

# --- Preflight -------------------------------------------------------------------------

for name in backend frontend; do
  pidfile="$RUN_DIR/$name.pid"
  if [ -f "$pidfile" ] && kill -0 "$(cat "$pidfile")" 2>/dev/null; then
    echo "Alchemy is already running ($name PID $(cat "$pidfile")). Stop it with scripts/stop.sh." >&2
    exit 1
  fi
done

for port in "$BACKEND_PORT" "$FRONTEND_PORT"; do
  pids=$(listener_pids "$port")
  if [ -n "$pids" ]; then
    echo "Port $port is already in use by PID $pids. Free it first (kill $pids)." >&2
    exit 1
  fi
done

PYTHON=$(find_python)
if [ -z "$PYTHON" ] || ! "$PYTHON" -c 'import uvicorn' 2>/dev/null; then
  echo "uvicorn not found. Set up the backend first:" >&2
  echo "  cd server && python -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt" >&2
  exit 1
fi

if [ ! -d "$ROOT/client/node_modules" ]; then
  echo "Frontend dependencies missing. Run: cd client && npm install" >&2
  exit 1
fi

if [ ! -f "$ROOT/server/.env" ]; then
  echo "Warning: server/.env not found; chat needs GOOGLE_API_KEY (see server/.env.example)." >&2
fi

mkdir -p "$RUN_DIR"

# --- Launch ----------------------------------------------------------------------------

(cd "$ROOT/server" && exec nohup "$PYTHON" -m uvicorn app.main:app --reload \
  --host 127.0.0.1 --port "$BACKEND_PORT") \
  > "$RUN_DIR/backend.log" 2>&1 < /dev/null &
echo $! > "$RUN_DIR/backend.pid"

(cd "$ROOT/client" && export BACKEND_URL="${BACKEND_URL:-http://127.0.0.1:$BACKEND_PORT}" \
  && exec nohup npm run dev -- --port "$FRONTEND_PORT") \
  > "$RUN_DIR/frontend.log" 2>&1 < /dev/null &
echo $! > "$RUN_DIR/frontend.pid"

if ! wait_for backend "http://127.0.0.1:$BACKEND_PORT/health" "$(cat "$RUN_DIR/backend.pid")" "$RUN_DIR/backend.log" \
  || ! wait_for frontend "http://localhost:$FRONTEND_PORT/" "$(cat "$RUN_DIR/frontend.pid")" "$RUN_DIR/frontend.log"; then
  "$ROOT/scripts/stop.sh" > /dev/null
  exit 1
fi

cat <<EOF

Alchemy is running
  App:   http://localhost:$FRONTEND_PORT
  API:   http://127.0.0.1:$BACKEND_PORT  (health check: /health)
  Logs:  .run/backend.log, .run/frontend.log
Stop with scripts/stop.sh
EOF
