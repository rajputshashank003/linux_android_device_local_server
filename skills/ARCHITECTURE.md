# Architecture

## Layers

1. Browser: landing.html is public. ui.html contains the authenticated file manager and in-page tabs. hosting.html and dev.html are standalone authenticated pages. main_navigation.html is injected at a marker.
2. HTTP boundary: server.py uses ThreadingHTTPServer and FileHandler. It serves fixed repository pages, authenticates management/file routes, checks browser mutation origin, validates file paths and dispatches services.
3. Feature services: agent.py, local_ai.py, rag.py, chat.py, dev_terminal.py, hosting.py, health.py, db_explorer.py, direct_host.py, server_logs.py and cron_jobs.py (a scheduler thread plus a small worker pool inside the server process; one server per machine runs it, by `cron-scheduler.lock`).
4. Persistence: app_db.py owns SQLite. Agent tags use ignored JSON. Models, hosting runtime data/logs/config, supervisor state/logs and credentials live outside Shared.
5. Termux operations: lan_host.py supervises managed server/LAN/mDNS/existing tunnel child processes. Shell scripts and boot hook provide operator startup and recovery.

## Data flow

Browser request → FileHandler authentication/origin checks → route validation → feature service → SQLite or bounded filesystem/process operation → response.

Shared files are resolved beneath server.ROOT; traversal and symlink paths are rejected. Agentic Chat loads history from the selected owner-scoped conversation and chooses local or remote provider explicitly. RAG indexes explicitly selected files and stores chunks in SQLite. Hosting creates private runtime state and persistent metadata; image and Node-source workflows are distinct. Dev creates a PTY session, issues a short-lived one-use ticket and replays bounded output after transport reconnect. The Termux supervisor separately checks process identity, readiness and network/resource layers.

## Route model

/ is public static landing, except the legacy /?view=agentic route requires auth. Admin routes and API/file operations use server-side Basic auth. /ws/dev is dispatched before generic GET authentication but performs its own one-use-ticket, origin, session and protocol checks; ticket issuance is authenticated. /ws/chat reaches its handler after generic auth. Published hosting routes use a separate configured application origin and publication rules.

## Constraints and decisions

- Existing route behavior and Python backend remain the source of truth. A staged React/Vite client now exists under `client/`, and it is the default interface; legacy pages remain switchable (`MYFOREVER_FRONTEND=legacy`, `/ui?mode=legacy`). The Python server still maps only explicit page routes; it does not use a catch-all SPA fallback. The staged build is served through a Vite-manifest allowlist.
- Python stdlib core; optional imports are lazy where possible.
- SQLite is embedded; there is no database daemon.
- PRoot shares host kernel and is not Docker-equivalent isolation.
- Termux is not systemd. Android may defer or suppress jobs and can terminate the whole app package.
- Public availability depends on the actual tunnel/network setup.
