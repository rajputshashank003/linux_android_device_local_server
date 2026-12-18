#!/usr/bin/env bash
# Build the React client (client/dist) locally. client/dist is not committed.
#
# Usage: bash scripts/build_client.sh [--auto|--force|--detach]
#   (no flag)  Build when client/dist is missing or stale; exit with the build's status.
#   --auto     Same, but never fail: if Node.js is missing or the build fails, print a
#              warning (the server then serves the classic interface) and exit 0.
#   --force    Always build; exit with the build's status.
#   --detach   Check quickly, then run --auto in the background and return at once, so the
#              server starts first. Used by the start scripts. Log: client-build.log in
#              $MYFOREVER_STATE_DIR (default ~/.local/state/myforever).
# Builds into a temporary folder and swaps it in only on success, so a running server
# never sees a half-written client/dist. Works with bash on Termux, Linux and macOS.
set -uo pipefail

mode=default
case "${1:-}" in
    '') ;;
    --auto) mode=auto ;;
    --force) mode=force ;;
    --detach) mode=detach ;;
    -h | --help)
        sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'
        exit 0
        ;;
    *)
        printf '[FAIL] Unknown option: %s (use --auto, --force or --detach)\n' "$1" >&2
        exit 2
        ;;
esac

ROOT="$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)"
CLIENT="$ROOT/client"
DIST="$CLIENT/dist"
MANIFEST="$DIST/.vite/manifest.json"
LOCK="$CLIENT/.build_client.lock"

say() { printf '[build-client] %s\n' "$*"; }

# Inputs that change the bundle. Missing entries are skipped.
stale_inputs() {
    local name
    for name in src index.html admin.html package.json package-lock.json vite.config.ts tsconfig.json public; do
        [ -e "$CLIENT/$name" ] && printf '%s\n' "$CLIENT/$name"
    done
}

dist_is_stale() {
    [ -s "$MANIFEST" ] || return 0
    local inputs=() line newer
    while IFS= read -r line; do inputs+=("$line"); done < <(stale_inputs)
    [ "${#inputs[@]}" -gt 0 ] || return 1
    newer="$(find "${inputs[@]}" -newer "$MANIFEST" -print 2>/dev/null | head -n 1)"
    [ -n "$newer" ]
}

needs_install() {
    local stamp="$CLIENT/node_modules/.package-lock.json"
    [ -d "$CLIENT/node_modules" ] || return 0
    [ -f "$stamp" ] || return 0
    [ -n "$(find "$CLIENT/package-lock.json" -newer "$stamp" -print 2>/dev/null)" ]
}

fallback_warning() {
    # One paragraph; never includes secrets or environment values.
    printf '[WARN] %s The server will start anyway and serve the classic interface until the React build exists. To fix it, install Node.js (Termux: pkg install nodejs; Linux/macOS: Node.js 20 or newer from your package manager or nodejs.org), then run: bash scripts/build_client.sh   Set MYFOREVER_SKIP_CLIENT_BUILD=1 to skip this check.\n' "$1" >&2
}

fail() {
    # $1 = message, $2 = exit status for non-auto modes
    if [ "$mode" = auto ]; then
        fallback_warning "$1"
        exit 0
    fi
    printf '[FAIL] %s\n' "$1" >&2
    exit "${2:-1}"
}

if [ "$mode" = detach ]; then
    # Fast checks stay in the foreground so their messages reach the person starting the server.
    if ! dist_is_stale; then
        say 'client/dist is up to date; no build needed.'
        exit 0
    fi
    if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
        fallback_warning 'Node.js and npm were not found, so the React interface (client/dist) could not be built.'
        exit 0
    fi
    state="${MYFOREVER_STATE_DIR:-$HOME/.local/state/myforever}"
    mkdir -p "$state" 2>/dev/null || state="$CLIENT"
    log="$state/client-build.log"
    (umask 077; : > "$log") 2>/dev/null || log=/dev/null
    # Detached from the caller's session and file descriptors (the service manager's start lock is fd 9).
    if command -v setsid >/dev/null 2>&1; then
        setsid bash "$0" --auto </dev/null >>"$log" 2>&1 9>&- &
    else
        nohup bash "$0" --auto </dev/null >>"$log" 2>&1 9>&- &
    fi
    say "Building the React interface in the background (pid $!, log: $log). The classic interface is served until it is ready; reload the page afterwards."
    exit 0
fi

if [ "$mode" != force ] && ! dist_is_stale; then
    say 'client/dist is up to date; no build needed.'
    exit 0
fi

if [ ! -f "$CLIENT/package.json" ] || [ ! -f "$CLIENT/package-lock.json" ]; then
    fail 'The client sources (client/package.json, client/package-lock.json) are missing, so the React interface cannot be built.' 1
fi

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
    fail 'Node.js and npm were not found, so the React interface (client/dist) could not be built.' 127
fi

# Single builder at a time (two starts racing must not run two npm installs in one tree).
if ! mkdir "$LOCK" 2>/dev/null; then
    other="$(cat "$LOCK/pid" 2>/dev/null || true)"
    if [[ "$other" =~ ^[0-9]+$ ]] && kill -0 "$other" 2>/dev/null; then
        fail "Another client build is already running (pid $other)." 1
    fi
    rm -rf "$LOCK"
    mkdir "$LOCK" 2>/dev/null || fail 'Could not create the client build lock.' 1
fi
printf '%s\n' "$$" > "$LOCK/pid"
STAGE="$CLIENT/.dist-build-$$"
OLD="$CLIENT/.dist-old-$$"
trap 'rm -rf "$LOCK" "$STAGE" "$OLD"' EXIT
trap 'exit 130' INT TERM

cd "$CLIENT" || fail 'Could not enter the client directory.' 1
say "Using Node $(node --version 2>/dev/null) and npm $(npm --version 2>/dev/null)."
if needs_install; then
    say 'Installing client dependencies (npm ci). On Termux this can take several minutes...'
    if ! npm ci --include=dev --no-audit --no-fund; then
        fail 'Installing the client dependencies (npm ci) failed.' 1
    fi
    say 'Dependencies installed.'
fi
say 'Building the React interface (npm run build). On Termux this can take a few minutes...'
started=$(date +%s)
# Build beside the live bundle; the current client/dist keeps being served until the swap.
if ! npm run build -- --outDir "$STAGE" --emptyOutDir; then
    fail 'The React interface build (npm run build) failed. The previous client/dist is unchanged.' 1
fi
if [ ! -s "$STAGE/.vite/manifest.json" ]; then
    fail "The build finished but did not produce a manifest. The previous client/dist is unchanged." 1
fi
# Keep the previous build's files (listed in its manifest) beside the new ones: a page opened before this deploy can
# still load the screens it has not opened yet. Only one build back is kept, so client/dist does not grow.
if [ -s "$MANIFEST" ]; then
    node -e '
const m = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
const out = new Set();
for (const e of Object.values(m)) for (const f of [e.file, ...(e.css || []), ...(e.assets || [])]) if (f) out.add(f);
for (const f of out) if (/^[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+$/.test(f)) console.log(f);
' "$MANIFEST" 2>/dev/null | while IFS= read -r rel; do
        if [ -f "$DIST/$rel" ] && [ ! -e "$STAGE/$rel" ]; then
            cp -p "$DIST/$rel" "$STAGE/$rel" 2>/dev/null || true
        fi
    done
fi
# Two renames: the window without client/dist is microseconds, and the server falls back to the
# classic pages for it rather than serving a mix of old and new files.
if [ -e "$DIST" ] && ! mv "$DIST" "$OLD"; then
    fail 'Could not replace client/dist (permission problem?).' 1
fi
if ! mv "$STAGE" "$DIST"; then
    [ -e "$OLD" ] && mv "$OLD" "$DIST"
    fail 'Could not move the new build into client/dist; the previous build was restored.' 1
fi
rm -rf "$OLD"
say "React interface built in $(($(date +%s) - started))s: client/dist is ready."
exit 0
