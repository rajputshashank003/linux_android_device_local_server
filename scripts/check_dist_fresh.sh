#!/usr/bin/env sh
set -eu
repo_dir=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
(cd "$repo_dir/client" && npm run build)
if ! git -C "$repo_dir" diff --quiet -- client/dist; then
  echo 'client/dist is stale; rebuild and include the generated changes.' >&2
  exit 1
fi
untracked=$(git -C "$repo_dir" ls-files --others --exclude-standard -- client/dist)
if [ -n "$untracked" ]; then
  echo 'client/dist contains untracked build output; commit the reviewed build.' >&2
  exit 1
fi
echo 'client/dist freshness: PASS'
