#!/usr/bin/env sh
# Usage: check_commit_message.sh <commit-message-file>
# Enforces the authorship rule in skills/COMMITS_AND_FORMATTING.md. Exits 1 with a fix hint on violation.
set -eu
message_file=${1:?commit message file required}
required_name=rajputshashank003
author=$(git var GIT_AUTHOR_IDENT | sed 's/ <.*//')
status=0
if [ "$author" != "$required_name" ]; then
  echo "commit-msg: author is '$author'; commits in this repo must be authored as '$required_name'." >&2
  echo "  Fix: git config user.name $required_name && git config user.email 120770676+$required_name@users.noreply.github.com" >&2
  status=1
fi
# Agent attribution: co-author trailers and generated-by lines naming an AI tool or vendor.
if grep -Eiq '^(co-authored-by|signed-off-by):.*(claude|anthropic|codex|openai|chatgpt|gpt|copilot|cursor|gemini|devin|aider|bot)' "$message_file" \
  || grep -Eiq '(generated|written|created) (with|by) .*(claude|codex|chatgpt|copilot|cursor|gemini|ai agent)' "$message_file"; then
  echo 'commit-msg: remove AI-agent attribution (Co-Authored-By / "Generated with" lines) from the message.' >&2
  status=1
fi
exit $status
