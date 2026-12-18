#!/data/data/com.termux/files/usr/bin/bash
# Manage only the lan_host.py supervisor and its own managed children.
set -u
umask 077
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
PYTHON="$(command -v python 2>/dev/null || command -v python3 2>/dev/null || true)"
STATE="$HOME/.local/state/myforever"
CONFIG="$HOME/.config/myforever"
LOG="$STATE/supervisor.log"
PIDFILE="$STATE/supervisor.pid"
PASSFILE="$CONFIG/server_password"
mkdir -p "$STATE"
chmod 700 "$STATE" 2>/dev/null || true

usage() {
    cat <<'HELP'
Usage: bash myforever_service.sh COMMAND
  configure-password  Save the existing/desired server password privately for unattended starts
  start               Start one detached YouNode/LAN/Cloudflare supervisor
  stop                Stop that supervisor and only the children it owns
  restart             Restart its managed server child without downtime (hand-over; does not restart the tunnel)
  deploy              git pull --ff-only, check, rebuild the client if needed, then restart without downtime
  status              Check supervisor, authenticated server response, and tunnel metrics
  health              Check authenticated API/database readiness, RAM, storage, and tunnel metrics
  recovery-test       Request a controlled backend restart and wait for readiness
  watchdog-enable     Enable a persisted Android JobScheduler supervisor fallback (15m minimum)
  watchdog-disable    Disable the Android JobScheduler fallback
  watchdog-status     Show Android JobScheduler fallback registration
  logs                Follow the supervisor log
  diagnose            Run the existing diagnostic script
HELP
}

# Command line of a live pid; /proc on Linux/Android, ps elsewhere (macOS has no /proc).
pid_cmdline() {
    if [ -d /proc/self ]; then
        [ -r "/proc/$1/cmdline" ] || return 1
        tr '\0' ' ' < "/proc/$1/cmdline" 2>/dev/null
    else
        ps -p "$1" -o command= 2>/dev/null
    fi
}

pid_alive() {
    pid_cmdline "$1" >/dev/null
}

verified_supervisor() {
    [ -r "$PIDFILE" ] || return 1
    local pid cmd
    IFS= read -r pid < "$PIDFILE" || return 1
    [[ "$pid" =~ ^[0-9]+$ ]] || return 1
    cmd="$(pid_cmdline "$pid")" || return 1
    case "$cmd" in
        *"$ROOT/lan_host.py"*"--manage-server"*) printf '%s' "$pid"; return 0 ;;
        *) return 1 ;;
    esac
}

HANDOVER_RESULT="${MYFOREVER_STATE_DIR:-$STATE}/handover.json"

# Ask the supervisor for a restart (SIGUSR1) and wait for its outcome in handover.json. With hand-over the new server
# starts beside the old one and port 8000 never closes; terminal shells keep running. Returns 0 when it succeeded.
request_restart() {
    local pid="$1" since result capable
    since="$(date +%s)"
    capable="$("$PYTHON" - "${MYFOREVER_STATE_DIR:-$STATE}/supervisor.json" "$pid" <<'PY'
import json, sys
try:
    data = json.load(open(sys.argv[1]))
except (OSError, ValueError):
    data = {}
print("yes" if data.get("pid") == int(sys.argv[2]) and data.get("handover") else "no")
PY
    )"
    if [ "$capable" != yes ]; then
        kill -USR1 "$pid" 2>/dev/null || { printf 'Server restart signal failed.\n' >&2; return 1; }
        printf 'This supervisor cannot hand over (it started before this feature, or the system lacks SO_REUSEPORT), so the server restarts the old way, with a few seconds of downtime. Restart the supervisor once (stop, then start, from the Termux app) to get zero-downtime restarts.\n'
        sleep 3
        for _ in $(seq 1 60); do
            if [ "$("$PYTHON" - "$ROOT" "$PASSFILE" <<'PY'
import sys
sys.path.insert(0, sys.argv[1])
import lan_host
print(lan_host.server_readiness(sys.argv[2])[0])
PY
            )" = ready ]; then
                printf 'The server is back.\n'
                return 0
            fi
            sleep 1
        done
        printf 'The server did not come back within 60 s; check: bash myforever_service.sh logs\n' >&2
        return 1
    fi
    kill -USR1 "$pid" 2>/dev/null || { printf 'Server restart signal failed.\n' >&2; return 1; }
    printf 'Asked the supervisor to restart the server (pid %s); waiting for the result...\n' "$pid"
    for _ in $(seq 1 "${MYFOREVER_RESTART_WAIT:-180}"); do
        sleep 1
        result="$("$PYTHON" - "$HANDOVER_RESULT" "$since" <<'PY'
import json, sys
try:
    data = json.load(open(sys.argv[1]))
except (OSError, ValueError):
    sys.exit(0)
if data.get("at", 0) >= float(sys.argv[2]) - 1 and data.get("outcome") in ("ok", "failed"):
    print(data["outcome"] + "|" + str(data.get("message", "")))
PY
        )"
        case "$result" in
            ok\|*) printf '%s\n' "${result#ok|}"; return 0 ;;
            failed\|*) printf '%s\n' "${result#failed|}" >&2; return 1 ;;
        esac
    done
    printf 'No restart result yet; check: bash myforever_service.sh logs\n' >&2
    return 1
}

rotate_log() {
    [ -f "$LOG" ] || return 0
    local bytes
    bytes="$(wc -c < "$LOG" 2>/dev/null || printf '0')"
    if [ "${bytes//[!0-9]/}" -ge 2097152 ] 2>/dev/null; then
        [ ! -e "$LOG.2" ] || mv -f "$LOG.2" "$LOG.3"
        [ ! -e "$LOG.1" ] || mv -f "$LOG.1" "$LOG.2"
        mv -f "$LOG" "$LOG.1"
    fi
}

probe_server() {
    "$PYTHON" - <<'PY'
import http.client, sys
try:
 c=http.client.HTTPConnection('127.0.0.1',8000,timeout=2); c.request('GET','/')
 r=c.getresponse(); status=r.status; server=r.getheader('Server',''); r.read(256); c.close()
 if 'TermuxFileServer' not in server: print('wrong-service'); sys.exit(2)
 print(status)
except Exception: sys.exit(1)
PY
}

case "${1:-}" in
    configure-password)
        [ ! -e "$PASSFILE" ] || { printf 'Refusing to overwrite the existing private password file.\n' >&2; exit 1; }
        mkdir -p "$CONFIG" && chmod 700 "$CONFIG"
        "$PYTHON" - "$PASSFILE" <<'PY'
import getpass, os, sys
path=sys.argv[1]
a=getpass.getpass('Enter the YouNode password to retain for unattended restarts: ')
b=getpass.getpass('Confirm password: ')
if not a or a != b:
 print('Passwords are empty or do not match; no file written.', file=sys.stderr); sys.exit(1)
fd=os.open(path, os.O_WRONLY|os.O_CREAT|os.O_EXCL, 0o600)
try:
 os.write(fd, a.encode('utf-8'))
 os.fsync(fd)
finally: os.close(fd)
print('Private password file created. The password was not displayed or logged.')
PY
        ;;
    watchdog-enable)
        [ -x "$ROOT/myforever_android_watchdog.sh" ] || { printf 'Android watchdog script is missing or not executable.\n' >&2; exit 1; }
        command -v termux-job-scheduler >/dev/null 2>&1 || { printf 'Install the Termux termux-api package first: pkg install termux-api\n' >&2; exit 1; }
        termux-job-scheduler --script "$ROOT/myforever_android_watchdog.sh" --job-id 84532017 --period-ms 900000 --network none --battery-not-low false --storage-not-low false --persisted true || { printf 'Android JobScheduler rejected the persisted fallback job.\n' >&2; exit 1; }
        printf 'Enabled persisted Android fallback job 84532017 (minimum interval 15 minutes; Android may defer it).\n'
        termux-job-scheduler --pending
        ;;
    watchdog-disable)
        if command -v termux-job-scheduler >/dev/null 2>&1; then termux-job-scheduler --cancel 84532017; else printf 'termux-job-scheduler is unavailable; no change made.\n' >&2; exit 1; fi
        ;;
    watchdog-status)
        if command -v termux-job-scheduler >/dev/null 2>&1; then termux-job-scheduler --pending; else printf 'termux-job-scheduler is unavailable.\n'; exit 1; fi
        ;;
    start)
        if command -v flock >/dev/null 2>&1; then
            exec 9>"$STATE/start.lock"
            if ! flock -n 9; then
                printf 'Another YouNode start request is in progress; no duplicate was launched.\n'
                exit 0
            fi
        else
            # No flock (macOS): an atomic mkdir lock still prevents two concurrent launches.
            start_lock="$STATE/start.lock.d"
            if ! mkdir "$start_lock" 2>/dev/null; then
                holder="$(cat "$start_lock/pid" 2>/dev/null || true)"
                if [[ "$holder" =~ ^[0-9]+$ ]] && kill -0 "$holder" 2>/dev/null; then
                    printf 'Another YouNode start request is in progress; no duplicate was launched.\n'
                    exit 0
                fi
                rm -rf "$start_lock"; mkdir "$start_lock" 2>/dev/null || { printf 'Could not take the start lock.\n' >&2; exit 1; }
            fi
            printf '%s\n' "$$" > "$start_lock/pid"
            trap 'rm -rf "$start_lock"' EXIT
        fi
        for file in server.py lan_host.py lan_access.py mdns_advertise.py; do
            [ -f "$ROOT/$file" ] || { printf 'Required YouNode file is missing: %s\n' "$file" >&2; exit 1; }
        done
        [ -d "$ROOT/shared" ] || { printf 'Shared file directory is missing; refusing startup.\n' >&2; exit 1; }
        if pid="$(verified_supervisor)"; then
            printf 'YouNode supervisor is already running (pid %s). No duplicate started.\n' "$pid"
            exit 0
        fi
        [ -s "$PASSFILE" ] || { printf 'Unattended start requires a private password file. Run: bash myforever_service.sh configure-password\n' >&2; exit 1; }
        [ -f "$ROOT/lan_host.py" ] || { printf 'lan_host.py is missing.\n' >&2; exit 1; }
        [ -n "$PYTHON" ] && [ -x "$PYTHON" ] || { printf 'Python was not found.\n' >&2; exit 1; }
        if command -v termux-wake-lock >/dev/null 2>&1; then
            termux-wake-lock >/dev/null 2>&1 || printf '[%s] wake-lock request failed or Termux:API companion unavailable\n' "$(date '+%Y-%m-%d %H:%M:%S %z')" >> "$LOG"
        fi
        rotate_log
        printf '[%s] starting supervisor\n' "$(date '+%Y-%m-%d %H:%M:%S %z')" >> "$LOG"
        chmod 600 "$LOG" 2>/dev/null || true
        cd "$ROOT" || exit 1
        if command -v setsid >/dev/null 2>&1; then
            # A separate session survives shell/terminal hangup and avoids inheriting its process group.
            nohup setsid env TERMUX_SERVER_PASSWORD_FILE="$PASSFILE" "$PYTHON" -u "$ROOT/lan_host.py" --manage-server >> "$LOG" 2>&1 </dev/null 9>&- &
        else
            # Keep the portable fallback for Termux/Unix environments without util-linux setsid.
            nohup env TERMUX_SERVER_PASSWORD_FILE="$PASSFILE" "$PYTHON" -u "$ROOT/lan_host.py" --manage-server >> "$LOG" 2>&1 </dev/null 9>&- &
        fi
        pid=$!
        (umask 077; printf '%s\n' "$pid" > "$PIDFILE")
        sleep 2
        if verified_supervisor >/dev/null; then
            printf 'Started YouNode supervisor (pid %s). Check: bash myforever_service.sh status\n' "$pid"
            # The server is already up; a missing or stale React build is made in the background
            # (classic pages are served meanwhile). Never inherits the start lock (fd 9).
            if [ "${MYFOREVER_SKIP_CLIENT_BUILD:-}" != 1 ] && [ -f "$ROOT/scripts/build_client.sh" ]; then
                MYFOREVER_STATE_DIR="$STATE" bash "$ROOT/scripts/build_client.sh" --detach 9>&- || true
            fi
        else
            printf 'Supervisor did not remain running. Inspect: bash myforever_service.sh logs\n' >&2
            exit 1
        fi
        ;;
    stop)
        if ! pid="$(verified_supervisor)"; then
            printf 'No verified YouNode supervisor is running. Existing unmanaged processes were left untouched.\n'
            exit 0
        fi
        kill -TERM "$pid" 2>/dev/null || { printf 'Could not signal verified supervisor pid %s.\n' "$pid" >&2; exit 1; }
        for _ in $(seq 1 15); do
            pid_alive "$pid" || break
            sleep 1
        done
        if pid_alive "$pid"; then
            printf 'Supervisor is still stopping (pid %s); inspect logs before taking further action.\n' "$pid"
        else
            printf 'Supervisor stopped; only children it created are stopped.\n'
            command -v termux-wake-unlock >/dev/null 2>&1 && termux-wake-unlock >/dev/null 2>&1 || true
        fi
        ;;
    restart)
        if pid="$(verified_supervisor)"; then
            if pid_alive "$pid" && kill -0 "$pid" 2>/dev/null; then
                request_restart "$pid" || exit 1
                printf 'Only the server restarted; the tunnel, proxy and terminal shells kept running.\n'
            fi
        else
            printf 'No verified supervisor is running. Starting the supervised deployment.\n'
            exec bash "$ROOT/myforever_service.sh" start
        fi
        ;;
    deploy)
        # Update this checkout and switch to the new code without closing port 8000. Safe to run from the browser
        # terminal (Codex included): shells live in the shell host and keep running.
        if ! pid="$(verified_supervisor)"; then
            printf 'No verified supervisor is running; deploy needs one. Start it with: bash myforever_service.sh start\n' >&2
            exit 1
        fi
        cd "$ROOT" || exit 1
        command -v git >/dev/null 2>&1 || { printf 'git is not installed.\n' >&2; exit 1; }
        if [ -n "$(git status --porcelain --untracked-files=no 2>/dev/null)" ]; then
            printf 'This checkout has uncommitted changes to tracked files; commit or stash them first. Nothing was changed.\n' >&2
            exit 1
        fi
        before="$(git rev-parse HEAD)" || exit 1
        printf 'Pulling the latest code (fast-forward only)...\n'
        git pull --ff-only || { printf 'git pull failed; the running server was not touched.\n' >&2; exit 1; }
        after="$(git rev-parse HEAD)"
        if [ "$before" = "$after" ]; then
            printf 'Already up to date (%s); no restart needed.\n' "$(git rev-parse --short HEAD)"
            exit 0
        fi
        changed="$(git diff --name-only "$before" "$after")"
        printf 'Updated %s -> %s (%s file(s) changed).\n' "$(git rev-parse --short "$before")" "$(git rev-parse --short "$after")" "$(printf '%s\n' "$changed" | grep -c .)"
        py_changed="$(printf '%s\n' "$changed" | grep -E '\.py$' | while IFS= read -r f; do [ -f "$f" ] && printf '%s\n' "$f"; done)"
        if [ -n "$py_changed" ] && ! printf '%s\n' "$py_changed" | tr '\n' '\0' | xargs -0 "$PYTHON" -m py_compile; then
            printf 'A changed Python file does not compile; the running server keeps the previous code. To go back: git reset --hard %s\n' "$before" >&2
            exit 1
        fi
        if printf '%s\n' "$changed" | grep -q '^client/' && [ "${MYFOREVER_SKIP_CLIENT_BUILD:-0}" != 1 ]; then
            printf 'Client changed; building it (the current build keeps being served until the new one is ready)...\n'
            MYFOREVER_STATE_DIR="${MYFOREVER_STATE_DIR:-$STATE}" bash "$ROOT/scripts/build_client.sh" || {
                printf 'Client build failed; nothing was restarted. The previous client/dist is unchanged.\n' >&2
                exit 1
            }
        fi
        request_restart "$pid" || exit 1
        # The supervisor and the shell host keep the code they started with; say so instead of ending shells.
        full="$(printf '%s\n' "$changed" | grep -E '^(lan_host|pty_host|pty_protocol|dev_terminal|reliability_state|lan_network|handover)\.py$' | tr '\n' ' ')"
        if [ -n "$full" ]; then
            printf 'Note: %swas changed. The server runs the new code now, but the supervisor and the terminal shell host keep the previous version until a full restart (stop, then start, from the Termux app), which ends open terminal shells. Do that when convenient.\n' "$full"
        fi
        printf 'Deployed %s without downtime.\n' "$(git rev-parse --short HEAD)"
        ;;
    status)
        if pid="$(verified_supervisor)"; then printf 'Supervisor: running (pid %s)\n' "$pid"; else printf 'Supervisor: stopped\n'; fi
        if [ -n "$PYTHON" ]; then
            result="$(probe_server 2>/dev/null)"; rc=$?
            if [ "$rc" -eq 0 ]; then
                case "$result" in 401) printf 'YouNode port 8000: responding; HTTP 401 is the expected unauthenticated password challenge.\n' ;; *) printf 'YouNode port 8000: responding (HTTP %s).\n' "$result" ;; esac
            else printf 'YouNode port 8000: not responding as the expected service.\n'; fi
        fi
        "$PYTHON" - <<'PY'
import http.client
try:
 c=http.client.HTTPConnection('127.0.0.1',20241,timeout=1); c.request('GET','/metrics'); r=c.getresponse(); body=r.read(128000).decode('utf-8','replace'); c.close()
 count=next((line.rsplit(' ',1)[1] for line in body.splitlines() if line.startswith('cloudflared_tunnel_ha_connections ')),None)
 print('Cloudflare Tunnel: '+(f'metrics active edges={count}' if r.status==200 and count is not None else 'metrics endpoint unavailable'))
except Exception: print('Cloudflare Tunnel: metrics endpoint unavailable (not proof that no connector exists)')
PY
        ;;
    health)
        if pid="$(verified_supervisor)"; then printf 'Supervisor: running (pid %s)\n' "$pid"; else printf 'Supervisor: stopped\n'; fi
        "$PYTHON" - "$ROOT" "$PASSFILE" <<'PY'
import sys
sys.path.insert(0, sys.argv[1])
import lan_host
state, detail = lan_host.server_readiness(sys.argv[2])
print(f'Local API and database: {state} ({detail})')
resources = lan_host.resource_snapshot(sys.argv[1])
for label, key in (("Available system memory", "availableMemoryBytes"),
                   ("Total storage", "totalStorageBytes"),
                   ("Used storage", "usedStorageBytes"),
                   ("Free storage", "freeStorageBytes")):
    value = resources[key]
    if value is None:
        print(f'{label}: unavailable')
    else:
        print(f'{label}: {value / (1024 ** 3):.2f} GiB ({value:,} bytes)')
connections = lan_host.tunnel_connections()
print('Cloudflare Tunnel: ' + (f'{connections} active edges' if connections is not None else 'metrics unavailable (connector process/config must be checked separately)'))
try:
    from reliability_state import ReliabilityState
    saved = ReliabilityState().snapshot()
    print('Recovery state: ' + str((saved.get('serviceState') or {}).get('overall', 'unknown')))
    print('Backend/tunnel restarts: ' + str((saved.get('restartCounts') or {}).get('backend', 0)) + '/' + str((saved.get('restartCounts') or {}).get('tunnel', 0)))
    network = saved.get('networkState') or {}
    print('Connectivity: ' + str(network.get('classification', 'unverified')) + ' (device-side sample; may be stale)')
    print('Last successful health check: ' + str(saved.get('lastSuccessfulHealthCheck') or 'not recorded'))
    if not saved.get('persistenceAvailable', True): print('Recovery state persistence: unavailable (' + str(saved.get('persistenceError')) + ')')
except Exception as exc:
    print('Recovery state: unavailable (' + type(exc).__name__ + ')')
sys.exit(0 if state == 'ready' else 1)
PY
        ;;
    recovery-test)
        if ! pid="$(verified_supervisor)"; then
            printf 'No verified managed supervisor is running; refusing to disturb the server.\n' >&2
            exit 1
        fi
        printf 'Requesting a controlled restart of only the supervisor-managed YouNode backend.\n'
        kill -USR1 "$pid" 2>/dev/null || { printf 'Could not request the managed backend restart.\n' >&2; exit 1; }
        ready_count=0
        for _ in $(seq 1 60); do
            result="$("$PYTHON" - "$ROOT" "$PASSFILE" <<'PY'
import sys
sys.path.insert(0, sys.argv[1])
import lan_host
print(lan_host.server_readiness(sys.argv[2])[0])
PY
            )"
            if [ "$result" = ready ]; then
                ready_count=$((ready_count + 1))
                if [ "$ready_count" -ge 2 ]; then
                    printf 'Recovery test passed: backend and database readiness returned on consecutive checks.\n'
                    exit 0
                fi
            else
                ready_count=0
            fi
            sleep 1
        done
        printf 'Recovery test failed: backend did not become ready within 60 seconds. Inspect logs.\n' >&2
        exit 1
        ;;
    logs)
        if command -v tail >/dev/null 2>&1; then tail -n 100 -F "$LOG"; else cat "$LOG"; fi
        ;;
    diagnose)
        exec bash "$ROOT/diagnose_myserver.sh"
        ;;
    *) usage; exit 2 ;;
esac
