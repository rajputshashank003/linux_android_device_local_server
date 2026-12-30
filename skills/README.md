# YouNode repository knowledge

This is the concise, source-checked reference for maintainers and AI coding agents. The project is a Python standard-library HTTP server with inline HTML/CSS/JavaScript, optional AI/hosting modules, and Termux operations. Begin here, then read only task-relevant documents.

## How to use this knowledge

1. Read root AGENTS.md and agents/UNIVERSAL_AGENT_INSTRUCTIONS.md.
2. Read PROJECT_OVERVIEW.md and the relevant indexed documents, and use them to find the files to open instead of scanning the repository.
3. Verify in source every detail you rely on. These documents are an index and a summary, not proof; when they disagree with the code, the code wins and the document gets fixed. This describes the tracked repository, not necessarily a separate live deployment.
4. After code changes, follow CHANGE_MANAGEMENT.md, update summary.md and run python scripts/validate_knowledge.py.

## Document map

| Need | Read |
|---|---|
| Purpose and status | PROJECT_OVERVIEW.md, ../summary.md |
| Architecture and data flow | ARCHITECTURE.md, WORKFLOWS.md |
| Locate files/symbols | FILE_INDEX.md, FUNCTIONS_INDEX.md |
| HTTP, WebSocket and auth | API_DOCUMENTATION.md, SECURITY.md |
| Frontend/backend | FRONTEND.md, BACKEND.md |
| UI/UX rules, tokens, verification checklist, lessons | [UI_UX.md](UI_UX.md) |
| SQLite | DATABASE.md |
| Packages and settings | DEPENDENCIES.md, CONFIGURATION.md |
| Business rules/conventions | BUSINESS_LOGIC.md, CODING_CONVENTIONS.md |
| Tests and setup | TESTING.md, DEVELOPMENT_GUIDE.md |
| Documentation upkeep | CHANGE_MANAGEMENT.md |
| Commit author, no agent attribution, Prettier/pre-commit | [COMMITS_AND_FORMATTING.md](COMMITS_AND_FORMATTING.md) |
| Complex subsystems | modules/ and integrations/ |
| Agent entry points | agents/ |
| Frontend migration | ../docs/frontend-revamp/ and migration/README.md |

## Accuracy and scope

The vanilla-to-React migration is staged; read `migration/README.md` before frontend work.

“Verified in source” describes code; “tested” describes an actually run check; “historical” identifies prior reports; “device-dependent” means local Android/Termux configuration determines behavior. Runtime metrics, credentials, private deployments and database records are not copied here.

Generated/vendor assets under assets/pdfjs/ and assets/xterm/, user Shared files, caches, bytecode, configs, logs, databases and model weights are excluded from individual indexing. Their purpose and boundaries are documented instead.

## React frontend migration

See [`../docs/frontend-revamp/`](../docs/frontend-revamp/) for the staged migration plan, [`migration/README.md`](migration/README.md) for phase status, and [`FRONTEND.md`](FRONTEND.md) for current frontend behavior and local preview commands. The React client has in-progress feature screens; legacy pages remain authoritative and served by default until parity gates pass.

- [React frontend migration](modules/FRONTEND_REACT.md): current staged client architecture and security constraints.
- [Cron jobs](modules/CRON_JOBS.md): scheduler, run queue, catch-up after downtime, sandbox and the Cron screen.
