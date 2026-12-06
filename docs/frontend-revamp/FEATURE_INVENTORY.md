# Frontend feature inventory

Baseline source: `origin/main` commit `db902bfa9e2b611a0f97b2b3a631860512fa81e8`. Verified by inspecting page source and `server.py`. This is a fixed-page vanilla HTML/CSS/JavaScript frontend; at baseline there is no `client/`, npm manifest, Vite build, or SPA fallback.

## Pages and routes

| Page | Served routes | Access | Behavior |
|---|---|---|---|
| `landing.html` | `/` | Public | Product landing page and theme toggle; no API calls. |
| `ui.html` | `/admin`, `/admin/login`, `/agentic`, authenticated `/?view=agentic` | HTTP Basic | Main file workspace and in-page feature tabs; Agentic Chat has a dedicated route mode. |
| `hosting.html` | `/host`, `/host/new`, `/host/existing`, `/deployed/<id>` | HTTP Basic | Dedicated Host application with client-side history for subroutes. |
| `dev.html` | `/dev` | HTTP Basic | xterm-based browser PTY, authenticated session APIs and WebSocket. |
| `main_navigation.html` | Injected into selected authenticated pages | Same page auth | Shared Home/Agentic/Hosting/Dev/theme menu markup. |

`/hosted/<id>/…` is a separate published-application proxy and is handled before the admin page/API authentication branch. It must remain distinct from the protected management UI.

## Feature areas to migrate

1. Public landing page and theme toggle.
2. File list, folders, search, sort, breadcrumbs, management operations, upload progress, download, ZIP, and previews (image, video, audio, text, PDF.js).
3. Clipboard sync and public chat over native WebSocket.
4. Agent file list/tags, OpenRouter request, provider/model selection, local model download/load/unload/delete, memory optimization, PDF summary, and RAG index management.
5. Agentic Chat conversations, attachments, local/remote provider selection, activity feed and memory metrics.
6. Health dashboard, resource history, server logs, read-only Database Explorer.
7. Direct Hosting management and the separate OCI/Node hosting dashboard.
8. Dev terminal PTY sessions, xterm rendering, extra keys, settings, touch scroll behavior, WebSocket ticket/reconnect protocol.
9. Global menu, theme, routes, loading/error/toast/status behavior.

All are existing code paths at baseline; do not replace any with mock UI.

## State that must be preserved

| Storage | Key | Purpose |
|---|---|---|
| localStorage | `myforever-theme` | Shared light/dark/system preference. |
| localStorage | `myforever-agent-model-selection` | Agent model. |
| localStorage | `myforever-agent-provider` | Agent provider. |
| localStorage | `myforever-agentic-provider` | Agentic Chat provider. |
| localStorage | `myforever-chat-name` | Chat display name. |
| localStorage | `myforever-conversation-owner` | Random browser owner scope for persisted conversations; not authentication. |
| localStorage | `myforever-dev-terminal-settings` | Terminal visual and extra-key settings. |
| sessionStorage | `myforever-dev-session` | Current tab's terminal session identifier. |

Storage keys are observed in `ui.html` and `dev.html` at baseline. Never store the Basic Auth password or a derived token in browser storage.

## Endpoint inventory

The generated [legacy inventory](../../skills/migration/LEGACY_UI_INVENTORY.md) records statically found paths, keys, timers, IDs, and accessibility attributes. Static scanning cannot prove that every dynamic URL or branch was found; source review and parity scenarios remain required. Dynamic routes include file paths, conversation IDs, deployment IDs, and WebSocket URLs.
