# File and directory index

## Application sources

| Path | Responsibility |
|---|---|
| server.py | Backend entry point, FileHandler routes, auth/origin checks, Shared file operations, page/static serving and API dispatch. |
| ui.html | Main admin document: file workspace, Agent, chat, clipboard, Logs, Health, DB Explorer and Agentic Chat. |
| landing.html | Public root landing page. |
| hosting.html | Standalone Host overview/create/list/details UI. |
| dev.html | Terminal UI, xterm scrolling/settings, touch gestures, key toolbar, clipboard, viewport/PTY fitting, session reconnect, and Codex saved-chat resume shortcut. |
| main_navigation.html | Shared admin navigation injected by server page rendering. |
| app_db.py | SQLite connection/migrations, conversations/messages, index jobs/chunks and hosted metadata. |
| agent.py, agent_activity.py | OpenRouter file agent and bounded in-memory Agentic activity. |
| local_ai.py, rag.py | Fixed local model lifecycle/inference and local document indexing/retrieval. |
| chat.py | Authenticated in-memory WebSocket chat. |
| dev_terminal.py | PTY, ticket/session manager, WebSocket protocol and cleanup. |
| hosting.py, hosting_registry.py, hosting_runtimes.py | Validation, Docker Hub manifest preflight, runtime adapter, app lifecycle and proxy. |
| db_explorer.py | Read-only redacted SQLite inspection. |
| health.py, server_logs.py, reliability_state.py | Measurements, redacted event logs and atomic reliability state. |
| lan_host.py, lan_access.py, lan_network.py, mdns_advertise.py | Termux supervisor, local proxy, network detection and mDNS. |
| direct_host.py | Optional independent direct Caddy/domain and DNS helper. |
| dev.py | Development source-reload utility. |
| execution_engine/ | Controlled runtime diagnostics; separate from hosting deployment. |

## Scripts/configuration

| Path | Purpose |
|---|---|
| run_myforever.sh | Foreground standalone server launcher. |
| start_myserver.sh | Convenience wrapper for persistent service commands. |
| myforever_service.sh | Termux manager, password setup, status, health, logs, watchdog actions. |
| myforever_android_watchdog.sh | Optional Android JobScheduler fallback. |
| termux/boot/10-myforever.sh | Boot hook source for installation under Termux home. |
| diagnose_myserver.sh | Non-destructive platform diagnostics. |
| configure_openrouter.sh, configure_cloudflared_token.sh | Interactive private credential setup. |
| requirements-agent.txt | Optional pypdf requirement. No Python project manifest or npm manifest is tracked. |
| .gitignore | Excludes Shared user data, private config/state/logs and bytecode. |

## Tests and docs

test_platform.py covers routes/auth/files/DB/health/RAG; test_local_ai.py covers local model workflows; test_hosting.py covers deployment validation/lifecycle; test_dev_terminal.py covers PTY/tickets/reconnect; test_execution_engine.py covers controlled probes; test_server_logs.py covers redaction; test_termux_persistence.py covers supervisor policy. Full tests live in tests/.

README.md is end-user setup; context.md is historical handoff; docs/ contains hosting/security/reliability reports. Verify historical claims before presenting them as current.

## Exclusions

assets/pdfjs/6.4.299/ and assets/xterm/ are vendored browser libraries with licenses, not authored business logic. shared/, local databases, configs, caches, model weights and logs are runtime data, not source.
