# MyForever repository knowledge

This is the concise, source-checked reference for maintainers and AI coding agents. The project is a Python standard-library HTTP server with inline HTML/CSS/JavaScript, optional AI/hosting modules, and Termux operations. Begin here, then read only task-relevant documents.

## How to use this knowledge

1. Read root AGENTS.md and agents/UNIVERSAL_AGENT_INSTRUCTIONS.md.
2. Read PROJECT_OVERVIEW.md and the relevant indexed documents.
3. Verify security-sensitive or changing details in source. This describes the tracked repository, not necessarily a separate live deployment.
4. After code changes, follow CHANGE_MANAGEMENT.md, update summary.md and run python scripts/validate_knowledge.py.

## Document map

| Need | Read |
|---|---|
| Purpose and status | PROJECT_OVERVIEW.md, ../summary.md |
| Architecture and data flow | ARCHITECTURE.md, WORKFLOWS.md |
| Locate files/symbols | FILE_INDEX.md, FUNCTIONS_INDEX.md |
| HTTP, WebSocket and auth | API_DOCUMENTATION.md, SECURITY.md |
| Frontend/backend | FRONTEND.md, BACKEND.md |
| SQLite | DATABASE.md |
| Packages and settings | DEPENDENCIES.md, CONFIGURATION.md |
| Business rules/conventions | BUSINESS_LOGIC.md, CODING_CONVENTIONS.md |
| Tests and setup | TESTING.md, DEVELOPMENT_GUIDE.md |
| Documentation upkeep | CHANGE_MANAGEMENT.md |
| Complex subsystems | modules/ and integrations/ |
| Agent entry points | agents/ |

## Accuracy and scope

“Verified in source” describes code; “tested” describes an actually run check; “historical” identifies prior reports; “device-dependent” means local Android/Termux configuration determines behavior. Runtime metrics, credentials, private deployments and database records are not copied here.

Generated/vendor assets under assets/pdfjs/ and assets/xterm/, user Shared files, caches, bytecode, configs, logs, databases and model weights are excluded from individual indexing. Their purpose and boundaries are documented instead.
