#!/usr/bin/env sh
# Local UI-only Vite preview; binds to loopback and does not start backend APIs.
set -eu
repo_dir=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$repo_dir/client"
exec npm run dev
