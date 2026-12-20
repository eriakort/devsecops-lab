#!/usr/bin/env bash
# The lab dashboard: tickets, and a button to run their checks.
#   ./scripts/dashboard.sh start     start it in the background (does nothing if it already runs)
#   ./scripts/dashboard.sh stop
#   ./scripts/dashboard.sh status
#   ./scripts/dashboard.sh restart
#   ./scripts/dashboard.sh run       run it in the foreground (Ctrl+C to stop)
# The codespace starts it automatically (postStartCommand in .devcontainer/devcontainer.json).
# Open it from the PORTS tab ("Lab dashboard"). The port stays private: only you can open it.
set -euo pipefail
cd "$(dirname "$0")/.."

PORT="${DASHBOARD_PORT:-4173}"
PIDFILE=.lab/dashboard.pid
LOG=.lab/dashboard.log
mkdir -p .lab

# True if the pid file points at OUR server (a reused pid must never be killed by mistake).
running() {
  [ -f "$PIDFILE" ] || return 1
  local pid; pid="$(cat "$PIDFILE")"
  [[ "$pid" =~ ^[0-9]+$ ]] || return 1
  kill -0 "$pid" 2>/dev/null || return 1
  tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null | grep -q 'dashboard/server.js'
}

healthy() { curl -fsS --max-time 2 "http://127.0.0.1:${PORT}/api/health" >/dev/null 2>&1; }

need_node() {
  command -v node >/dev/null 2>&1 && return 0
  echo "node is not installed. Rebuild the codespace (Command Palette -> Codespaces: Rebuild Container)." >&2
  exit 1
}

start() {
  if running; then echo "Dashboard already running (pid $(cat "$PIDFILE")) on port ${PORT}."; return 0; fi
  need_node
  PORT="$PORT" nohup node dashboard/server.js >>"$LOG" 2>&1 </dev/null &
  echo $! > "$PIDFILE"
  disown 2>/dev/null || true
  for _ in $(seq 1 40); do
    if healthy; then echo "Dashboard running on port ${PORT}. Open it from the PORTS tab (\"Lab dashboard\")."; return 0; fi
    running || break
    sleep 0.25
  done
  echo "The dashboard did not start. Last lines of ${LOG}:" >&2
  tail -n 15 "$LOG" >&2 || true
  return 1
}

stop() {
  if running; then kill "$(cat "$PIDFILE")" && echo "Dashboard stopped."; else echo "Dashboard is not running."; fi
  rm -f "$PIDFILE"
}

case "${1:-start}" in
  start) start ;;
  stop) stop ;;
  restart) stop; start ;;
  status)
    if running && healthy; then echo "Dashboard running (pid $(cat "$PIDFILE")) on port ${PORT}."
    elif running; then echo "Dashboard process exists but does not answer. See ${LOG}."; exit 1
    else echo "Dashboard is not running. Start it with: ./scripts/dashboard.sh start"; exit 1; fi ;;
  run) need_node; PORT="$PORT" exec node dashboard/server.js ;;
  *) echo "Usage: ./scripts/dashboard.sh start|stop|restart|status|run" >&2; exit 2 ;;
esac
