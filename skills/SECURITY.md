# Security boundaries

## Authentication

The backend uses one admin HTTP Basic credential. window.akret is not server-side authentication and must not replace backend checks. Root landing is public; management/files/health/log/database routes require Basic auth. State-changing methods apply same-origin checks. Dev socket has separate ticket/origin/session authorization.

## Critical boundaries

- server.py: safe_path, symlink checks, upload bounds/temp writes, MIME policy, Basic auth, mutation Origin checks, request body bounds and response headers.
- dev_terminal.py: a real PTY as the Termux app user. One-use, short-lived ticket hash is bound to origin/session/purpose; WebSocket checks protocol and controller/auth lease. This grants shell access.
- pty_host.py/pty_protocol.py: the shell host owns the PTYs and listens only on a Unix socket (0600 in a 0700 directory, peer UID checked on Android, 4 MiB frame cap, server secrets removed from its environment). It trusts every process running as the Termux user: Termux plugins and hosted apps can list, read and type into the admin's shells. That is no new privilege (same-UID code can already ptrace them), but keep only trusted workloads on the device. A mirror whose host connection drops never asks the host to close the shell (`RemoteSession.lost`).
- Terminal links (`client/src/screens/DevTerminal/terminalLinks.ts`): only http(s), opened with `noopener,noreferrer`, and never on a plain click (Ctrl/Cmd-click, or a confirm on touch), because output can come from untrusted programs.
- Background jobs (`jobs.py`, `server.py start_job`): the worker gets private streams and every reply path is captured, so a job can never write to the connection that already answered 202. At most 32 running and 64 kept results. During a hand-over the stopping server writes its jobs, results included, to `~/.local/state/myforever/jobs/<id>.json` (mode 0600, folder 0700); ids are checked against `[A-Za-z0-9_-]{8,64}` before any file is read, and files are removed 10 minutes after the result.
- Cron jobs (cron_jobs.py, cron_runners.py, cron_sandbox.js): admin-only routes. Outbound requests (HTTP, health, alerts, script `fetch`) allow the internet, loopback and the LAN but refuse cloud metadata, link-local, multicast and unspecified addresses, checked on the connected socket and on every redirect; credentials are dropped on a redirect to another host. JavaScript runs in a separate Node process with the permission model (no files, child processes, workers, addons; network only), a memory cap, timeout, CPU limit, clean environment and empty private folder; Node calls this a seat belt, not a hostile-code boundary, which fits because only the admin can add code. Headers with secret-looking names are masked in reads; the alert webhook URL is never returned; logs record only kind, outcome and timings.
- hosting.py: executes app code under same Termux user via PRoot or Node. PRoot is not kernel-isolated Docker and is not safe multi-tenant containment. Use trusted admin-selected workloads.
- db_explorer.py: SQLite read-only URI/query_only, metadata-validated identifiers and redaction.
- agent.py/local_ai.py: keys remain server-side; external processing only when OpenRouter selected; local AI is loopback-only.
- server_logs.py/hosting.py: bounded logs with redaction; avoid prompt, credentials, environment values and private paths.

The React client (default UI) uses same-origin API requests and leaves Basic Authentication and mutation-origin authorization to the backend. The Vite proxy preserves Origin and Host (`changeOrigin: false`). Public React static files are limited to the manifest closure of the landing entry; admin closure needs authentication. React is the default; legacy pages remain selectable. Responses set nosniff, no-store, CSP, Referrer-Policy. Exceptions: hashed React `/static/` assets and vendored xterm assets send a long private cache header instead of no-store. `/static/` (frontend_serving.py) serves only manifest-listed files with allowlisted extensions under `client/dist/static`, is closed while every page is legacy, and checks auth before the file lookup so unauthenticated callers cannot probe which admin bundles exist. Hosted public origin rules are documented in docs/security-hosted-app-origins.md. Do not assume proxy headers are trustworthy identity.

Do not commit Shared files, database/runtime state, credentials, backups or model files. Do not expose arbitrary command execution or runtime sockets. This is a single-admin personal environment, not a multi-tenant platform.

No dependency scanner manifest/workflow is currently tracked. Add security automation only after confirming tool compatibility; never auto-upgrade production packages.
