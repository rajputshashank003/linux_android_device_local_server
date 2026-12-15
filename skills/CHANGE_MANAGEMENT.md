# Change and knowledge maintenance

Documentation upkeep is part of completing code tasks.

READ EXISTING SKILLS → UNDERSTAND SOURCE/TESTS → PLAN → IMPLEMENT → IDENTIFY AFFECTED DOCS → UPDATE ONLY THOSE DOCS AND summary.md → VERIFY AGAINST SOURCE → RUN TESTS AND VALIDATOR → REVIEW DIFF/SECRETS/GIT SCOPE → COMPLETE.

## Update map

| Change | Update |
|---|---|
| Files/functions/modules | FILE_INDEX.md, FUNCTIONS_INDEX.md, relevant module doc, summary.md as needed. |
| HTTP/WebSocket/auth | API_DOCUMENTATION.md, SECURITY.md, WORKFLOWS.md, tests and summary. |
| Schema/path/migration | DATABASE.md, CONFIGURATION.md, API/workflow docs and tests. |
| UI route/state/design | FRONTEND.md, FILE_INDEX.md, workflows and summary. |
| Dependency/runtime/build | DEPENDENCIES.md, DEVELOPMENT_GUIDE.md, config and tests. |
| Operations/reliability | BACKEND.md, integrations/TERMUX_CLOUDFLARE.md, README/context where relevant. |
| Agent rules | CODING_CONVENTIONS.md, agents/*, root AGENTS.md. |
| New module, script, Termux hook or React screen/component folder | FILE_INDEX.md (required; CI checks it), a skills/modules/ doc for a new subsystem, summary.md. |
| Anything you had to rediscover in source | The skill that was missing or wrong, so the next agent does not repeat the search. |

## Rules and automation

Source and tests outrank stale docs. Label historical/device-dependent results. Never record secrets, user data or raw private logs. Keep the summary concise, portable and refreshed for meaningful architecture/interface/status changes.

Skills are an index and a summary: agents use them to find the right code, then verify in the source before relying on any fact. They never replace reading the code a change depends on.

**Enforcement.** `scripts/check_pr_rules.py` runs on every pull request (`.github/workflows/pr-rules.yml`). It fails when application code changes without any change under skills/, docs/ or summary.md (or README/AGENTS/CONTRIBUTING), when a new top-level module, script, Termux hook or React screen/component folder is not mentioned under skills/, or when the branch name is not `<type>-<short-name>` with type `feat`, `fix`, `chore` or `refactor`. The PR label `no-docs-needed` skips the knowledge rules for changes that really alter nothing an agent relies on. Run it locally: `python3 scripts/check_pr_rules.py --base origin/main`.

scripts/validate_knowledge.py checks required files and local Markdown links. It does not synchronize source or judge factual accuracy; agents must verify semantics manually. Update only affected docs after small changes; do not regenerate the full knowledge base.
