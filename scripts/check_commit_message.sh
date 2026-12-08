#!/usr/bin/env sh
# Usage: check_commit_message.sh <commit-message-file>
# Commit rules (skills/COMMITS_AND_FORMATTING.md). Exits 1 with a fix hint on violation.
#  - For everyone: no AI-agent attribution (Co-Authored-By trailers or "Generated with ..." lines).
#  - Opt-in per checkout: when `git config myforever.requiredAuthor` is set, the commit author
#    name must equal it (and the email must equal `myforever.requiredEmail` when that is set).
#    Outside contributors leave these unset and can commit under their own identity.
set -eu
message_file=${1:?commit message file required}
status=0
required_name=$(git config --get myforever.requiredAuthor 2>/dev/null || true)
required_email=$(git config --get myforever.requiredEmail 2>/dev/null || true)
if [ -n "$required_name" ] || [ -n "$required_email" ]; then
  ident=$(git var GIT_AUTHOR_IDENT)
  author=$(printf '%s\n' "$ident" | sed 's/ <.*//')
  email=$(printf '%s\n' "$ident" | sed -n 's/.*<\(.*\)>.*/\1/p')
  if [ -n "$required_name" ] && [ "$author" != "$required_name" ]; then
    echo "commit-msg: author is '$author'; this checkout requires '$required_name' (git config myforever.requiredAuthor)." >&2
    echo "  Fix: git config user.name '$required_name'   (or: git config --unset myforever.requiredAuthor, if this is not the owner's checkout)" >&2
    status=1
  fi
  if [ -n "$required_email" ] && [ "$email" != "$required_email" ]; then
    echo "commit-msg: author email is '$email'; this checkout requires '$required_email' (git config myforever.requiredEmail)." >&2
    echo "  Fix: git config user.email '$required_email'" >&2
    status=1
  fi
fi
# Agent attribution: co-author trailers and generated-by lines naming an AI tool or vendor.
if grep -Eiq '^(co-authored-by|signed-off-by):.*(claude|anthropic|codex|openai|chatgpt|gpt|copilot|cursor|gemini|devin|aider|bot)' "$message_file" \
  || grep -Eiq '(generated|written|created) (with|by) .*(claude|codex|chatgpt|copilot|cursor|gemini|ai agent)' "$message_file"; then
  echo 'commit-msg: remove AI-agent attribution (Co-Authored-By / "Generated with" lines) from the message.' >&2
  status=1
fi
exit $status
