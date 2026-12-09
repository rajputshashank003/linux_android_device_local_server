# Old vs new behavior ledger

The legacy HTML remains the behavior oracle. The current client has not completed an executable old-vs-new comparison. Source inventory, unit tests, route contract tests and a successful build do not establish parity.

| Scope | Legacy contract | React work in current branch | Comparison status |
|---|---|---|---|
| Public landing | `landing.html` is public, theme-aware and introduces MyFile. | React has a separate public entry and uses the existing theme key and repository URL; the content/design differ. | Browser parity not run; difference L11 remains unapproved for cutover. |
| Admin route and shell | `/admin` serves the full authenticated UI, tabs and APIs. | React admin route has a shell and Workspace panels; several panels are partial/generic. | Not parity-tested; not safe for default serving. |
| Files | List/search/path, folder-first display, upload progress, management, ZIP/download and type-specific previews. | React implements file listing, search, breadcrumbs, multi-upload, move, rename, delete, ZIP/download and PDF/media/text preview paths. | Component tests cover only a small subset; no browser/API shadow comparison. |
| Clipboard and Chat | Shared clipboard polls every 2.5 s with dirty/focus guard and a 10 MiB check (was 32 KiB, in memory); entries persist in SQLite with a searchable library (pins, titles, folders, bulk actions; see ../smart-clipboard.md); chat uses `/ws/chat`. | React has polling/editor and a native WebSocket client. | No end-to-end comparison; edge cases and exact behavior remain open. |
| Agent / Agentic Chat | File tags/selection limits, OpenRouter/local model lifecycle, RAG, conversation owner/history, activity and memory. | React includes basic request/model/conversation flows and markdown rendering; multiple model/RAG/activity workflows remain incomplete. | No parity run; test coverage incomplete. |
| Health, logs, database, direct hosting | Separate dashboards with polling, filtering, diagnostics and controls. | React displays basic API-backed views, with Database Explorer screen and direct-hosting actions. | No parity run; several views are generic and controls are not fully tested. |
| Hosting and Dev | Dedicated hosting routes and authenticated ticketed PTY/xterm terminal. | React route wrappers, deployment form/list/details and PTY terminal are present. Attach handshake has a focused test. | No browser/device parity; hosting lifecycle and real xterm workflow not fully verified. |

No deterministic fixture-backed Playwright parity suite has run. Current E2E specs are smoke workflows only and cannot replace the required checkpoint/fingerprint harness. Do not mark any scope parity-complete until the same fixture journey is run against legacy and React and all differences are resolved or approved in `skills/migration/DIVERGENCES.md`.
