# MyForever project summary

Portable handoff for an AI coding agent. The checked-out repository is the source of truth; a live Termux server may run from another directory.

## Purpose and stack

MyForever (rajputshashank003/linux_android_device_local_server) is a self-hosted file workspace for Termux/Android and ordinary Python. Backend: Python 3 ThreadingHTTPServer in server.py. Frontend: vanilla JavaScript/CSS in HTML documents. Persistence: SQLite via app_db.py. Core dependencies are Python standard library; optional PDF extraction uses pypdf. There is no npm build pipeline.

## Architecture and files

- server.py: HTTP routes, Basic auth, mutation Origin checks, fixed-page serving, Shared operations and API dispatch.
- ui.html: main admin app, file stream and tabbed Agent/chat/clipboard/logs/health/DB/Agentic Chat features.
- landing.html: public root page. hosting.html serves Host routes. dev.html provides browser terminal. main_navigation.html is injected shared admin navigation.
- app_db.py: schema v1–v3; conversations/messages, indexed docs/chunks, settings, indexing jobs, hosted_apps. Default ~/.local/share/myforever/platform.sqlite3 via MYFOREVER_DB_PATH; keep outside shared/.
- agent.py: OpenRouter file agent. local_ai.py: fixed GGUF model lifecycle and local inference. rag.py: local lexical index. agent_activity.py: bounded in-memory events.
- chat.py: in-memory authenticated WebSocket. dev_terminal.py: real PTY and one-use ticket WebSocket. dev.html uses vendored xterm 6 with 12k default configurable scrollback, touch-buffer scrolling, scroll-to-latest, viewport-aware resize, local terminal settings, extra keys, clipboard controls, and a `codex resume --all` saved-chat picker shortcut. This resumes saved Codex history in the online PTY; it cannot attach to another live local process. assets/xterm is vendored renderer.
- hosting.py/hosting_registry.py/hosting_runtimes.py: local app controller, manifest preflight, constrained PRoot OCI and separate Node source deployment. PRoot is not kernel-isolated Docker.
- health.py, db_explorer.py, server_logs.py, reliability_state.py: metrics, redacted read-only DB inspection, logs, persistent reliability journal.
- lan_host.py, lan_access.py, lan_network.py, mdns_advertise.py: Termux manager, local proxy, network discovery. Scripts include service manager, boot hook and optional JobScheduler fallback.
- execution_engine/ is controlled diagnostics, not deployment management. tests/ contains unittest suite. docs/ contains operational/history reports.

## Route and security model

/ is public landing. /admin, /agentic, /host, /dev, APIs and file operations are server-side Basic-auth protected. Browser mutations also check same-origin metadata. /ws/chat is behind HTTP auth. /ws/dev separately requires authenticated one-use origin/session/purpose ticket and controller/auth leases. This is actual shell access as Termux user. /hosted routes have separate publication/origin logic. Never rely on frontend hiding or window.akret for backend authorization.

## Data and workflows

Shared file operations reject path traversal/symlinks and upload through bounded temporary writes. Agentic conversations are owner-scoped in SQLite; provider selection determines local vs external processing. RAG indexes selected Shared files. Hosting keeps private config/logs/runtime data separate from public metadata. Termux supervisor restarts managed children but cannot override Android force-stop or power/network loss.

## Development

Foreground local start: create shared/ if absent, then bash run_myforever.sh; visit http://127.0.0.1:8000/admin. Persistent Termux commands are in README and myforever_service.sh; do not start competing port 8000 servers.

Full suite: python -m unittest discover -s tests -q. Other checks: python -m execution_engine.diagnostics; Python py_compile; bash -n manager/boot scripts; python scripts/validate_knowledge.py. No frontend build command; Node syntax check is optional if installed.

## Architecture decisions and limitations

Preserve server-side auth, APIs, SQLite and user files. Local inference must not fall back to cloud. Missing measurements stay unavailable. PRoot shares host kernel and is not hostile-code isolation. Android can defer jobs and kill Termux; no guaranteed force-stop recovery. Updating a checkout does not imply a separate live app directory changed.

## Current state and handoff

Knowledge-system work is on feat/repository-skills, branched from origin/main ba0fcd9 when inspected. Docs describe source; historical/live reports are not freshly verified by this docs task. Run full tests and doc validator before commit. Next work should start by reading AGENTS.md, skills/README.md and UNIVERSAL_AGENT_INSTRUCTIONS.md, then only relevant docs. Update affected skills and this summary after behavior changes.
