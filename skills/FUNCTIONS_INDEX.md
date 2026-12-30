# Function and call-flow index

Curated high-impact entry points. Recheck exact signatures in source before changes; helper details are grouped by module.

| Symbol | Inputs → result | Dependencies, callers and side effects |
|---|---|---|
| server.FileHandler.authenticate | Request headers → bool or 401 | Protects admin/API/file routes; constant-time Basic credential comparison. |
| server.FileHandler.same_origin_mutation / allow_same_origin_mutation | Request headers → bool or 403 | Applied before browser mutations; checks Fetch Metadata and Origin/Host. |
| server.safe_path(raw, allow_root=True) | Shared relative path → Path or None | Used by file operations; rejects traversal, symlinks and resolved paths outside Shared. |
| FileHandler.do_GET / do_POST / do_PUT / do_DELETE | HTTP request → page/API/file/action | Route dispatch; mutation methods authenticate and apply origin checks; service exceptions map to response codes. |
| app_db._connect / init | None → SQLite connection/schema status | Uses MYFOREVER_DB_PATH or private default, WAL/FK/busy timeout; refuses DB under Shared; migrations v1–v6 (v5 and v6 are atomic). |
| app_db.create_conversation/list_conversations/get_conversation/add_message/rename_conversation/delete_conversation | Owner/id/content → records/bool | Validate owner and persist conversation history in SQLite. |
| app_db.clipboard_save/current/list/item/update/bulk/delete/clear | Text, view/search/sort, organization changes → entries, counts, folders | Smart clipboard store; organization never edits text; never-organized entries beyond 100 are pruned. Raises ValueError, ClipboardNotFound, ClipboardConflict. |
| app_db.clipboard_folders/folder_create/folder_rename/folder_delete | Name/id → folders | Case-insensitive unique names, ≤100 folders; delete releases entries to Unfiled. |
| cron_jobs.api(method, path, query, data) | /api/cron request → (status, body) | Called by server.FileHandler.cron_request after auth/origin checks; maps NotFound/Conflict/ValueError to 404/409/400. |
| cron_jobs.start / stop | None → scheduler running / runs interrupted count | server.main; takes `cron-scheduler.lock`, recovers interrupted runs, starts `WORKERS` workers; stop waits for runs, keeps queued runs, releases the lock. |
| cron_jobs._tick / _dispatch / _claim | Due jobs → queued runs → next run for a worker | Missed-run detection and catch-up (`catch_up` skip/once/all), one pending run per job, queue cap 200, worker/script/memory limits, atomic claim. |
| cron_jobs.create_job/update_job/set_state/list_runs/run_now/cancel_run/test_run/queue_info/overview/summary | Job fields/ids → jobs, runs, queue | Soft delete keeps history; masked secrets; test runs store nothing. |
| cron_schedule.parse/next_times/missed_times/describe | Expression, zone, window → schedule, times, words | Classic cron day rules; DST gap skipped, repeated hour once. |
| cron_runners.run_http/run_script/send_alert/check_url | Job config → result dict | Address policy on the connected peer; Node with the permission model, memory/time/CPU limits. |
| app_db.upsert_document/retrieve_chunks/save_index_job/last_index_job | Chunk metadata/query/job → persisted index results | Called by rag.py; local bounded lexical index. |
| agent.scan_files/status/ask | Shared listing or question/client/model/selected paths/history → status/list/answer | Safe extraction and bounded OpenRouter API request; tag state is local ignored JSON. |
| local_ai.status/start_download/activate/unload/optimize_memory/chat/summarize_pdf/logs | Model/action/question/path → status/result | Fixed model allowlist, verified file and resource/runtime checks, local inference, no remote fallback. |
| rag.start/status/retrieve/remove | Selected Shared paths/query → job/status/chunks | Safe path validation, one worker, SQLite writes and lexical retrieval. |
| chat.Hub and handle_websocket | Socket/messages → bounded room events | In-memory chat and WebSocket framing; route is HTTP-authenticated. |
| dev_terminal.TerminalManager.create/get/list/close/issue/status | Owner/session/purpose/origin → session/status/ticket | Real PTY and one-use ticket hashes. websocket(handler) enforces ticket/origin/controller/auth lease and streams bounded input/output. |
| dev_terminal.flow_allowance / limit_output | sent, acked, paused / data, start, end, allowance | Output flow control for clients that attach with `flow`: bytes allowed before pausing (FLOW_HIGH/FLOW_LOW) and trimming a frame to that allowance. |
| dev.html fitTerminal/sendPtySize/initTouchScrolling/updateScrollControl/saveTerminalSettings | Viewport/touch/settings events → xterm view and PTY resize | Keeps xterm fitted to the visual viewport; sends resize only on changed columns/rows; scrolls normal scrollback while forwarding alternate-screen touch wheel input; settings persist locally. |
| hosting.create_application/create_node_source | Validated spec → queued deployment | Separate image/source workflows, unique ID/host port, DB metadata and worker. |
| hosting._run_job/_run_node_source_job/_spawn/_spawn_source/_wait_ready | App/spec → runtime process/readiness | Image/source preparation, structured subprocess argv, bounded/redacted logs and HTTP readiness. |
| hosting.start_application/stop_application/restart_application/delete_application/redeploy_application/recover_applications | App ID → status/public app | Per-app lock, ID/owner lookup and per-app process action; recovery reattaches or starts prior active rows once after server start. |
| hosting.runtime_status/list_applications/get_application/app_logs | None/app ID → capability or app/log data | Public serialization hides secret environment values. |
| hosting.proxy_request/is_hosted_path/public_app_origins/require_public_app_origin | Request/origin → restricted proxy result | Only known app ports/origins; do not expose arbitrary forwarding. |
| db_explorer.overview/table | None/table/page/limit/search/sort → redacted rows | Read-only URI/query_only, SQLite metadata allowlist, parameterized search and bounded pages. |
| health.snapshot/memory_snapshot | Probe flag → measured or unavailable metrics | OS/process/model/DB status; unavailable values stay null/unavailable. |
| lan_host.server_readiness/health_recovery_decision/classify_network_state/main | Observations → readiness/policy/supervisor loop | Local backend separated from LAN/internet/tunnel/public reachability; bounded retry/recovery. |
| ReliabilityState methods | State path/fields/events → bounded journal | Atomic private persistence; refuses unsafe state path and excludes credentials/request bodies. |
| server_logs.record/logs | Event/details/limit → bounded redacted logs | Allowlisted event fields and secret/query redaction. |
| execution_engine.diagnostics.run_diagnostics | Config → report/exit status | Fixed process/filesystem/loopback probes; doesn't install runtime or infer OCI from executable presence. |

## Typical call chains

- HTTP → FileHandler auth/origin → service module → SQLite/files/process.
- Agentic: /api/agentic/ask → conversation lookup/history → context_mentions.parse_mentions → local_ai.chat or agent.ask (with `mentions`) → persistence (mentions on the user message, context summary on the answer)/activity.
- Clipboard mentions: context_mentions.build_context(mentions, question, budget, mask) → app_db.clipboard_candidates (title ×4, text hits ≤5/term, pinned +2, newest) → labelled excerpts; context_mentions.preview → titles only; mask_secrets → `[secret hidden]`.
- Index: /api/rag/index → memory guard → rag.start → safe extraction → app_db chunks.
- Hosting: create API → validate and allocate port → persistent row/private config → worker/runtime → health path → optional proxy.
- Terminal: session API → PTY → ticket API → /ws/dev → replay/live input. Reconnect uses session identity; it must not create a replacement shell unnecessarily.
- Service: myforever_service.sh → detached lan_host.py → owned backend/network children → authenticated readiness.


## Frontend serving helpers

| Function | File | Behavior / side effects |
|---|---|---|
| `enabled_pages(environ=None, preference=None)` | `frontend_serving.py` | React pages for a request: browser cookie preference, then `MYFOREVER_REACT_PAGES`, then `MYFOREVER_FRONTEND` (default all React). |
| `enabled(page, environ=None, preference=None)` | `frontend_serving.py` | Checks one page against `enabled_pages`. |
| `default_mode(environ=None)` | `frontend_serving.py` | `legacy` only when `MYFOREVER_FRONTEND=legacy`, else `react`. |
| `preference_from_cookie(header)` | `frontend_serving.py` | Reads the `myforever_ui` cookie (`react`/`legacy`), ignoring malformed values. |
| `safe_switch_target(value)` | `frontend_serving.py` | Allowlists the `/ui` redirect target to known page paths; otherwise `/admin`. |
| `_manifest(dist_dir=None)` | `frontend_serving.py` | Reads the Vite manifest; returns `None` for absent/invalid data. |
| `_closure(entry_key, manifest)` | `frontend_serving.py` | Walks static and dynamic imports and computes the manifest file closure. |
| `static_files(dist_dir=None)` | `frontend_serving.py` | Returns all staged assets and the public landing dependency closure. |
| `page_path(page, dist_dir=None)` | `frontend_serving.py` | Resolves only the fixed landing/admin entry filenames. |
| `asset_path(request_path, dist_dir=None)` | `frontend_serving.py` | Resolves only exact manifest-listed paths under the built static directory; rejects traversal and outside symlinks. |
| `is_public_asset(request_path, dist_dir=None)` | `frontend_serving.py` | Checks membership in the landing entry closure. |
| `asset_content_type(path)` | `frontend_serving.py` | Uses Python's MIME database with binary fallback. |

## React client key functions

| Function | File | Responsibility |
|---|---|---|
| `apiRequest<T>` / `uploadFile` | `client/src/utils/api_request/utils.ts` | Same-origin requests, response/error normalization, Basic-auth-compatible credentials, and upload progress. |
| `useAgent` | `client/src/screens/Agent/useAgent.ts` | Agent/local-AI/RAG screen state, existing API calls, model/file selection, request status, bounded polling, model lifecycle actions, RAG state, and local memory optimization results. |
| `useWorkspace` | `client/src/screens/Workspace/useWorkspace.ts` | Workspace state, route query path, polling, stale request generation and file/clipboard actions. |
| `useHosting` | `client/src/screens/HostingOverview/useHosting.ts` | Shared hosting app/status loading and lifecycle operations. |
| `useDatabase` | `client/src/screens/Database/useDatabase.ts` | Database explorer state, table loading, search and pagination. |
| `useDevTerminal` | `client/src/screens/DevTerminal/useDevTerminal.ts` | Dev screen connection/session/error state. PTY and WebSocket lifecycle currently resides in `TerminalPanel.tsx`. |
| `createWebglRenderer` | `client/src/screens/DevTerminal/webglRenderer.ts` | Turns the xterm WebGL addon on/off with hardware check, fallback on context loss and a retry limit. |
| `createTouchScroller` | `client/src/screens/DevTerminal/touchScroller.ts` | Per-frame touch scrolling with momentum; wheel notches in the alternate screen. |
| `createOutputBatcher` | `client/src/screens/DevTerminal/outputBatcher.ts` | One xterm write per animation frame; acknowledges output after xterm processed it. |

These are current source locations, not evidence that legacy parity is complete.
