#!/usr/bin/env bash
# Build the React client (client/dist) locally. client/dist is not committed.
#
# Usage: bash scripts/build_client.sh [--auto|--force]
#   (no flag)  Build when client/dist is missing or stale; exit with the build's status.
#   --auto     Same, but never fail: if Node.js is missing or the build fails, print a
#              warning (the server then serves the classic interface) and exit 0.
#              Used by run_myforever.sh / start_myserver.sh before starting the server.
#   --force    Always build; exit with the build's status.
# Works with bash on Termux, Linux and macOS. Uses only portable tools (find -newer, mkdir).
set -uo pipefail

mode=default
case "${1:-}" in
    '') ;;
    --auto) mode=auto ;;
    --force) mode=force ;;
    -h | --help)
        sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'
        exit 0
        ;;
    *)
        printf '[FAIL] Unknown option: %s (use --auto or --force)\n' "$1" >&2
        exit 2
        ;;
esac

ROOT="$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)"
CLIENT="$ROOT/client"
MANIFEST="$CLIENT/dist/.vite/manifest.json"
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
trap 'rm -rf "$LOCK"' EXIT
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
if ! npm run build; then
    fail 'The React interface build (npm run build) failed.' 1
fi
if [ ! -s "$MANIFEST" ]; then
    fail "The build finished but did not produce ${MANIFEST#"$ROOT"/}." 1
fi
say "React interface built in $(($(date +%s) - started))s: client/dist is ready."
exit 0
