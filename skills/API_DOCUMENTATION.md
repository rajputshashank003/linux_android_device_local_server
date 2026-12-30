# HTTP and WebSocket APIs

All requests route through server.FileHandler. Unless marked public, HTTP routes require the existing admin Basic password; the application has one admin credential, not a multi-user account model. State-changing methods also check same-origin metadata. JSON request bodies are bounded.

## Pages and file routes

| Method/path | Authentication and behavior |
|---|---|
| GET / | Public landing page; legacy /?view=agentic requires auth. Serves `client/dist/index.html` when React is selected for `landing` (default), otherwise `landing.html`. |
| GET /ui?mode=react\|legacy\|default&next=/path | Authenticated. Sets or clears the per-browser `myforever_ui` cookie and 303-redirects to an allowlisted page (`/admin` otherwise). 400 for an unknown mode. |
| GET /admin, /admin/login, /agentic | Authenticated React admin entry when `admin` is selected (default); otherwise `ui.html`. |
| GET /host, /host/new, /host/existing, /deployed/<safe-id> | Authenticated React admin entry when `host` is selected; otherwise `hosting.html`. |
| GET /dev | Authenticated React admin entry when `dev` is selected; otherwise `dev.html`. |
| GET /assets/xterm/* and /assets/pdfjs/* | Authenticated fixed allowlisted assets. |
| GET /static/<file> | React build assets, only while at least one React page is selected. Files must be listed in `client/dist/.vite/manifest.json` and have an allowlisted extension (js, css, fonts, raster images; never html/svg). Public only for the landing entry's import closure while `landing` is enabled; everything else needs auth, checked before the file lookup. Sent with `Cache-Control: private, max-age=31536000, immutable` and `Content-Security-Policy: default-src 'none'`. |
| GET /preview?path=, /download?path=, /zip?path= | Authenticated Shared file stream/archive. |
| /hosted/<id>/... | Hosting proxy dispatch before generic auth; publication and separate-origin policy determine public/private access. |

## Read APIs

| GET path | Result |
|---|---|
| /api/capabilities | Feature availability booleans; not an authorization grant. |
| /api/list?path= and /api/search?q= | Shared entries/search results. |
| /api/clipboard | Current shared text (newest saved entry) and update time. |
| /api/clipboard/history?q=&view=&folder=&sort=&limit= | Smart clipboard library: entries for All/Pinned/Unfiled/a folder, server-side search, sort, counts and folders. See [smart clipboard](../docs/smart-clipboard.md). |
| /api/clipboard/folders | Clipboard folders with entry counts. |
| /api/agent/status and /api/agent/files | Agent config and bounded file list. |
| /api/local-ai/status?model= and /api/local-ai/logs | Model status and logs, no key values. |
| /api/conversations?owner= and /api/conversations/<id>?owner= | Owner-scoped persistent conversations. |
| /api/agentic/activity?owner=&after=&limit=&requestId=&conversationId= | Bounded owner-scoped in-memory activity. |
| /api/rag/status | Index job/doc status. |
| /api/health/live, /api/health/ready, /api/health?probe= | Liveness, DB readiness, broader health; authenticated. `reliability` includes `lastHeartbeat` and the newest 10 `outages`. |
| /api/agentic/metrics/memory | Measured memory, nullable if unavailable. |
| /api/database/overview and /api/database/table?name=&page=&limit=&search=&sort=&direction= | Read-only schema/table data; maximum 100 rows per page. |
| /api/hosting/status, /api/hosting/apps, /api/hosting/apps/<id>, /api/hosting/apps/<id>/logs | Runtime inventory, deployments, diagnostics/log tail. |
| /api/direct-hosting/status and /api/direct-hosting/logs | Optional direct-host status/logs. |
| /api/logs?limit= | Redacted bounded events plus component tails: `outages`, `reliability` (supervisor journal), `supervisor` (`~/.local/state/myforever/supervisor.log`), `android-watchdog`, `cloudflared`, `local-ai`, `direct-proxy`, `dns-updater`, and `manual-start` when `myserver.log` exists. |
| /api/dev/status and /api/dev/sessions | PTY capability and sessions. Status includes `persistentSessions`: true when shells run in the shell host and survive server restarts. |

## Mutations

- GET/PUT /api/clipboard: current shared text (newest saved entry); PUT stores up to 10 MiB of UTF-8 text in SQLite (`clipboard_items`, schema v5). Saving identical text refreshes the time instead of duplicating.
- GET /api/clipboard/history: pinned first, then newest (or `sort=oldest`) summaries with `title`/`autoTitle`, 280-character `preview` (around the first match when `q` is set), `pinned`, `folderId`/`folderName`, plus `folders`, `counts` and `current`. Only the newest 100 never-organized entries are kept; pinned, titled or filed entries are never pruned. GET /api/clipboard/history/<id>: full text.
- PUT /api/clipboard/history/<id> `{title?, pinned?, folderId?}`: organization only, never the text. POST /api/clipboard/history/bulk `{ids, action: move|pin|unpin|delete, folderId?}` (≤500 ids). DELETE /api/clipboard/history/<id> removes one entry; DELETE /api/clipboard/history clears unsorted entries (`?scope=all` clears everything).
- POST /api/clipboard/folders `{name}` (409 duplicate, case-insensitive), PUT /api/clipboard/folders/<id> `{name}`, DELETE /api/clipboard/folders/<id> (entries move to Unfiled, never deleted). Full contract: [docs/smart-clipboard.md](../docs/smart-clipboard.md).
- PUT /api/agent/tags: file/tag metadata validated by agent module.
- PUT /api/mkdir and /api/upload: Shared paths; upload is bounded to 512 MiB and streamed.
- POST /api/rename, /api/move, /api/delete: structured Shared operations.
- POST /api/dev/sessions: empty object; creates actual shell, accepts no command or path.
- POST /api/dev/tickets: sessionId and purpose `connect` (default), `reauth` or `takeover`; short-lived one-use ticket. `connect` answers 409 while another live connection holds the session's controller lease; `takeover` skips that check (same owner only: the session lookup is owner-scoped) so the user can move a shell from another tab. Unknown purposes → 404.
- DELETE /api/dev/sessions/<id>: closes only selected session.
- POST /api/hosting/apps or /api/hosting/source: OCI image or separate Node source config, returns queued deployment.
- POST /api/hosting/apps/<id>: start/stop/restart/redeploy/publish/delete; delete requires confirmation ID.
- POST /api/conversations, /api/conversations/message, /rename, /delete: owner-scoped CRUD.
- POST /api/agentic/ask and /api/agent/ask: conversation-aware or file-grounded assistant. Both, and POST /api/local-ai/chat, accept optional `mentions` (≤3 `{source:"clipboard", scope, folderId?}`) that add ranked, labelled clipboard excerpts; OpenRouter gets secret-masked text. Answers then carry clipboard `sources` and a text-free `context` summary.
- POST /api/context/preview `{mentions, question}`: titles of the matching clipboard entries (≤12, secret-looking titles masked) for the cloud send confirmation; never entry text. Details: [docs/clipboard-mentions.md](../docs/clipboard-mentions.md).
- Compression: replies of 1 KiB or more with a JSON, HTML, JS, CSS or SVG type are gzipped when the request accepts gzip (`Content-Encoding: gzip`, `Vary: Accept-Encoding`). File downloads, ranges and zips are never compressed. `/api/health/ready` only checks that the database answers; `/api/health` row counts are cached for 10 s.
- Background jobs (`jobs.py`): POST /api/agentic/ask, /api/agent/ask, /api/local-ai/chat and /api/local-ai/documents/summarize accept `"async": true` and then answer `202 {"jobId"}` at once (503 when 32 jobs are running). GET /api/jobs/<id> returns `{"state":"running","elapsedSeconds"}` or `{"state":"done","status":<the HTTP status the request would have had>,"result":<its JSON body>}`; 404 once unknown or expired (10 min after it finished); 503 (retry) while a zero-downtime restart is handing jobs from the previous server to the new one (see docs/termux-reliability.md). The job runs the same handler code, so validation and errors are unchanged. Without `async` the endpoints behave as before. Why: Cloudflare ends a request after 100 s, and local inference on the tablet can take longer. The React client always uses jobs (`apiJob` in utils/api_request/utils.ts, polls every 1.5 s, keeps polling through short outages).
- Cron jobs (`cron_jobs.api`, guide [docs/cron-jobs.md](../docs/cron-jobs.md)): GET /api/cron (jobs, scheduler status, Node, alerts without the URL, queue, catch-up report, limits; `?refreshNode=1`), /api/cron/summary (counts for Home), /api/cron/queue, /api/cron/deleted, /api/cron/timezones, /api/cron/preview?schedule=&timezone=&count= (words + next times), /api/cron/jobs/<id>, /api/cron/jobs/<id>/runs?before=&limit=&status=, /api/cron/runs/<id>. POST /api/cron/jobs (201), /api/cron/jobs/<id>/run (202 `{runId}`, queued; 409 when already running or waiting, the queue is full or scheduling is off), /api/cron/jobs/<id>/pause|resume|restore, /api/cron/runs/<id>/cancel (waiting runs only), /api/cron/test (`"async": true` supported; stores nothing), /api/cron/alerts/test. PUT /api/cron/jobs/<id>, /api/cron/alerts. DELETE /api/cron/jobs/<id> hides the job and keeps its history. Headers with secret-looking names come back as `••••••`; sending the mask back keeps the stored value.
- POST /api/rag/index and /api/rag/remove: selected Shared file indexing.
- POST /api/local-ai/models/download, /models/activate, /models/unload, /models/delete, /memory/optimize, /chat, /documents/summarize: fixed local model workflows.
- POST /api/direct-hosting/<action>: optional diagnostics/config/start/stop/DNS operations. Review direct_host.py before operational use.

## WebSockets

/ws/chat is reached after the HTTP auth gate and carries in-memory chat. Display names are not verified identities. The server pings every 25 s (`PING_INTERVAL`) so proxies keep the socket, drops a peer silent for 75 s (`DEAD_AFTER`), and a send that cannot finish in 10 s (`SEND_TIMEOUT`) drops only that peer.

/ws/dev performs its own security check: authenticated ticket issuance, one-use ticket in Sec-WebSocket-Protocol, same-origin match, correct protocol, live owner/session match, a single-controller lease and renewable auth lease. PTY output replay is bounded (1 MiB per session): a fresh attach (`cursor` 0) gets the newest output, prefixed with the terminal modes active where it starts; a client whose cursor fell out of the buffer first receives `{"type":"notice","reset":true,"message":…}` and must clear its screen before the replay frames. A socket opened with a `takeover` ticket replaces a live controller; the replaced connection is sent a close frame with code **4004** (`TAKEN_OVER_CODE`, reason `taken over`) within about a second, and clients must not reconnect automatically on 4004 (they offer "Take back" instead). Other server close codes: 1000 shell exited / client close, 1002 protocol or frame timeout, 1008 auth lease expired, 4001 (log only) stale lease reclaimed, 4002 (log only) heartbeat timeout. Terminal access equals Termux-user shell access.

Optional `attach` fields (older servers ignore them, older clients do not send them): `"flow": true` asks for output flow control; the server confirms with `"flow": true` in `attached`, and the client then sends `{"type":"ack","sequence":n}` for output it has processed (integer, above the last ack, at most what was sent; invalid acks are ignored). The server pauses output above 256 KiB unacknowledged and resumes below 64 KiB; the attach replay counts as acknowledged, and a viewer that falls about 1 MiB behind makes the shell wait instead of losing output. `"renew": true` makes the server send `{"type":"renew"}` once per auth lease, 90 s before it ends; the client answers with a `reauth` ticket. `reauth` tickets have their own 30-per-minute rate budget.

Errors generally use a JSON error field and 400/401/403/404/409/429/500/503 responses as appropriate. Preserve server-side authorization.
