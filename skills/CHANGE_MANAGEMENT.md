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

## Rules and automation

Source and tests outrank stale docs. Label historical/device-dependent results. Never record secrets, user data or raw private logs. Keep the summary concise, portable and refreshed for meaningful architecture/interface/status changes.

scripts/validate_knowledge.py checks required files and local Markdown links. It does not synchronize source or judge factual accuracy; agents must verify semantics manually. Update only affected docs after small changes; do not regenerate the full knowledge base.
