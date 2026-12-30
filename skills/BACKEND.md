# Backend

server.py is the HTTP entry point. main() initializes Shared and SQLite schema, resolves the Basic password from TERMUX_SERVER_PASSWORD or permission-checked TERMUX_SERVER_PASSWORD_FILE (with an interactive standalone path), and starts ThreadingHTTPServer. Default bind is 0.0.0.0:8000; MYFOREVER_BIND_ADDRESS can override it. Feature modules are imported lazily in route handlers.

## Services

- agent.py: bounded Shared-file/OpenRouter assistant.
- local_ai.py: fixed model registry, file/memory validation, local runtime and loopback inference.
- rag.py: one background index job using app_db.
- chat.py: authenticated in-memory WebSocket room.
- dev_terminal.py: PTY sessions and ticket WebSocket.
- hosting.py: deployment and proxy control plane.
- health.py, db_explorer.py, server_logs.py: metrics, read-only database view and redacted event records.
- direct_host.py: optional separately managed Caddy/DNS tooling.
- cron_jobs.py (+ cron_schedule.py, cron_runners.py, cron_sandbox.js): scheduler thread started in main() (one per machine via `cron-scheduler.lock`), persistent SQLite run queue with a small worker pool, catch-up after downtime; see [modules/CRON_JOBS.md](modules/CRON_JOBS.md).

## Concurrency and errors

ThreadingHTTPServer permits overlapping requests. Protect shared mutable state with existing locks, serialize app lifecycle per ID, bound queues/work/buffers, and avoid blocking expensive optional work in core paths. SQLite is embedded. Preserve expected error responses and do not return secret values.

## Authentication

FileHandler.authenticate protects admin/API/file routes. Public landing is deliberate. Mutations call allow_same_origin_mutation. The Dev WebSocket performs ticket/origin/session checks independently. Review route order before changing auth; published hosting requests have separate public/private routing rules.
