# Testing

Run from repository root: python -m unittest discover -s tests -q.

Tests use unittest and generally isolate DB/files/runtime in temporary paths; external providers are mocked. A mocked provider test is not live-provider proof.

| Test file | Main coverage |
|---|---|
| tests/test_platform.py | Route auth, same-origin mutation, public/admin pages, files, SQLite, health, activity, RAG and DB explorer. |
| tests/test_local_ai.py | Fixed model registry, memory/loading, local-only inference, model APIs and PDF bounds. |
| tests/test_hosting.py | Manifest/architecture, runtime adapter, config, unique ports, multi-app lifecycle, publication and auth. |
| tests/test_dev_terminal.py | PTY shell, 5,000+ line output capture, resize/signals, tickets, origin/purpose, reconnect, control/auth lease, WebSocket input and terminal UX contracts. |
| tests/test_execution_engine.py | Controlled process, timeout, filesystem, loopback and honest OCI status. |
| tests/test_server_logs.py | Redaction, rotation and auth. |
| tests/test_termux_persistence.py | Backoff, process adoption, readiness/recovery, network/resource/state and scripts. |
| tests/test_clipboard.py, tests/test_smart_clipboard.py | Clipboard storage, limits and routes; folders, pins, titles, search, bulk actions, retention, v4→v5 migration and organize routes. |
| tests/test_cron_jobs.py | Cron schedules, DST, missed runs, URL policy on the connected socket, HTTP/health runners, Node sandbox limits (skipped without Node 20+), store, masking, history, scheduler catch-up modes and start-up delay, worker and low-memory limits, full queue and cancel, recovery and stop, alerts, v5→v6 migration and HTTP routes. |
| tests/test_knowledge_docs.py | Required knowledge files and internal Markdown links. |
| tests/test_migration_inventory.py | Inventory regeneration and static scanner contracts. |

Other checks:
- python -m py_compile server.py app_db.py hosting.py dev_terminal.py local_ai.py lan_host.py scripts/validate_knowledge.py
- bash -n myforever_service.sh myforever_android_watchdog.sh termux/boot/10-myforever.sh
- python -m execution_engine.diagnostics
- python scripts/validate_knowledge.py
- python scripts/inventory_frontend.py
- python scripts/audit_test_strength.py
- If Node exists, check extracted inline scripts using node --check.

Frontend migration uses the legacy pages as an oracle; see `docs/frontend-revamp/EVALUATION_PLAN.md` and `skills/migration/README.md`. Do not report parity until repeatable browser checks ran.

Report fresh tests separately from historical docs. Hardware/live tests need a safe staging or approved maintenance window.
