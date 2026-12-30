# File and directory index

## Application sources

| Path | Responsibility |
|---|---|
| server.py | Backend entry point, FileHandler routes, auth/origin checks, Shared file operations, page/static serving and API dispatch. |
| ui.html | Main admin document: file workspace, Agent, chat, clipboard, Logs, Health, DB Explorer and Agentic Chat. |
| landing.html | Public root landing page. |
| hosting.html | Standalone Host overview/create/list/details UI. |
| dev.html | Terminal UI, xterm scrolling/settings, touch gestures, key toolbar, clipboard, viewport/PTY fitting, session and reconnect logic. |
| main_navigation.html | Shared admin navigation injected by server page rendering. |
| app_db.py | SQLite connection/migrations (v1–v6), conversations/messages, index jobs/chunks, hosted metadata, the smart clipboard (entries, folders) and the cron tables (v6; `connection()` for feature modules). |
| agent.py, agent_activity.py | OpenRouter file agent and bounded in-memory Agentic activity. |
| context_mentions.py | "@" mentions for agent questions: validation, clipboard context within a budget, secret masking and the cloud preview ([docs/clipboard-mentions.md](../docs/clipboard-mentions.md)). |
| local_ai.py, rag.py | Fixed local model lifecycle/inference and local document indexing/retrieval. |
| chat.py | Authenticated in-memory WebSocket chat; server pings every 25 s and drops dead or stalled peers. |
| jobs.py | In-memory background jobs for slow POSTs (`"async": true`, GET /api/jobs/<id>), so AI answers outlast the proxy's 100 s limit; handed to the next server through private files during a zero-downtime restart. |
| cron_jobs.py | Cron jobs: validation, job store and never-deleted history, the scheduler thread (one per machine via `cron-scheduler.lock`), the persistent run queue and worker pool sized for a 4 GB device, catch-up after downtime, alerts and the `/api/cron` routes. See [modules/CRON_JOBS.md](modules/CRON_JOBS.md). |
| cron_schedule.py | Cron expression parser, per-timezone next/missed run times (daylight-saving aware), plain-words descriptions, timezone list and the device's zone. |
| cron_runners.py | One cron attempt: HTTP request, health check or sandboxed Node script, plus alert webhooks; the address policy checked on the connected socket. |
| cron_sandbox.js | Node runner for JavaScript cron jobs, started with Node's permission model; runs the code in a `vm` context and streams logs and the result as JSON lines. |
| dev_terminal.py | PTY, ticket/session manager, WebSocket protocol and cleanup; `RemoteSession` mirrors a shell kept by the shell host. |
| handover.py | Zero-downtime restarts: SO_REUSEPORT, ready file, primary lock, handover.json result, supervisor.json capability. |
| pty_host.py | Shell host started by lan_host.py: owns the PTYs so terminals survive server restarts; Unix socket only. |
| pty_protocol.py | Framing, socket path and safety checks shared by the shell host and the server. |
| hosting.py, hosting_registry.py, hosting_runtimes.py | Validation, Docker Hub manifest preflight, runtime adapter, app lifecycle and proxy. |
| db_explorer.py | Read-only redacted SQLite inspection. |
| health.py, server_logs.py, reliability_state.py | Measurements, redacted event logs and atomic reliability state. |
| lan_host.py, lan_access.py, lan_network.py, mdns_advertise.py | Termux supervisor, local proxy, network detection and mDNS. |
| direct_host.py | Optional independent direct Caddy/domain and DNS helper. |
| dev.py | Development source-reload utility. |
| execution_engine/ | Controlled runtime diagnostics; separate from hosting deployment. |

## Frontend migration records and scripts

| Path | Purpose |
|---|---|
| docs/smart-clipboard.md | Smart clipboard guide: workflows, API, schema v5 migration, retention, decisions, tests, limitations. |
| docs/frontend-revamp/ | Migration decisions, inventory, baseline, architecture, parity and test/security reports. |
| client/ | Staged React/Vite source and committed build; current screens are previews, not a full replacement. |
| client/src/App.tsx | React admin route tree (default interface; legacy pages switchable). |
| client/src/screens/ | React landing, workspace, Agent, database, Agentic Chat, hosting and Dev terminal screens (the default UI). |
| client/src/screens/Home/ | Signed-in home at `/home` (YouNode logo, Home tab): ambient aurora (fixed, runs up behind the clear header), greeting, the **Ask bar** (`components/AskBar.tsx`: prompt starters; Enter hands the text to Agentic Chat as an unsent draft through `utils/agentic_draft.ts`), live status chips (server, tunnel, memory, storage, model), launch cards for Tools/Agentic/Terminal/Hosting with what is running (mouse-following light), the **Device brief** (`components/DeviceBrief.tsx`, `insights_for` in `helpers.ts`: tunnel/memory/storage/failed or stopped apps first, then the model being off and no shells; live values only), quick actions and recent clipboard with copy. `useHomeData.ts` polls every 20 s; each source fails on its own and features that are off are neither shown nor fetched. |
| client/src/screens/CronJobs/ | Cron section of the Workspace (Tools → Cron): job list with filters and run strips, the run queue panel, "Back after downtime" notice, job detail with history, run modal, editor (schedule builder, masked headers, missed-run options, Test run) and alert settings. `useCronJobs.ts` polls; `helpers.ts` holds labels and the schedule builder. See [modules/CRON_JOBS.md](modules/CRON_JOBS.md). |
| client/src/utils/api_request/cron.ts | Typed `/api/cron` client (`cronApi`); test runs go through `apiJob`. |
| client/src/utils/agentic_draft.ts | Hands a prompt from Home to the Agentic composer through sessionStorage (`myforever-agentic-draft`), never the URL; `take_agentic_draft` reads it once and clears it. `useAgenticChat` puts it in the composer and focuses it; nothing is sent until Send. |
| client/src/screens/Agent/ | Agent screen, hook, typed context, file/model/RAG workflows, and focused behavior tests. |
| client/src/screens/DevTerminal/ | `/dev` terminal: `DevTerminal.tsx` page (split layout, `useTerminalPage.ts` shared state, `useSessions.ts` shared list + per-pane selection), `components/TerminalPane.tsx` (one pane = `useDevTerminal.ts`: xterm, socket, clipboard, fullscreen), `connection.ts`/`keepalive.ts`/`protocol.ts` (PTY WebSocket, take-over), `resizeScheduler.ts` (per-frame fit, settled PTY resize, holds small resizes while typing), `webglRenderer.ts` (WebGL renderer + fallback), `touchScroller.ts` (touch momentum, alternate-screen wheel notches), `outputBatcher.ts` (per-frame output, flow-control acks). `terminalLinks.ts` (clickable http(s) links via xterm's link-provider API, no extra addon; Ctrl/Cmd-click, or `linkPrompt.tsx` asks on touch). `resizeScheduler.ts` also reports at most every 250 ms during a long divider drag so full-screen programs follow it live. See skills/modules/TERMINAL_AND_RELIABILITY.md. |
| client/src/components/SplitPane/ | Generic two-pane resizable splitter: `SplitPane.tsx`, `useSplitDrag.ts` (pointer capture, one rAF write per frame, commit + localStorage on pointerup, WAI-ARIA window-splitter keys), `splitMath.ts`, `SplitPane.css` (hairline, wide hit area, drag overlay, global resize cursor). Used by the `/dev` split terminal. |
| client/src/components/AppShell/ | Admin layout: glass header + primary nav (Tools, Agentic, Hosting, Terminal), the "Open beside" rail, and the page/tool split (`<main key={pathname}>` is the split's primary side; the tool panel lives outside it). `AppLink.tsx` + `navigation.ts` change page without a reload when React serves the target (`/api/capabilities` `reactAdmin/reactHost/reactDev`), closing a panel copy of that tool first. Narrow screens: `MobileTabBar.tsx` (bottom tab bar, hidden while typing via `useTyping.ts` or while a sheet is open) and the tool panel in a `Sheet`. |
| client/src/components/SidePanelSplit/ | Side panel split (px-sized pane beside the page, collapse, swap side) + `useSidePanelDrag` WAI-ARIA window splitter (pointer capture, rAF CSS-variable writes, keyboard, snap-collapse, persisted size). No dependency. |
| client/src/components/ToolPanel/ | Tool side panel: `tools.ts` registry, `useToolPanel` (persisted tool/side/path), `ToolHost` (separate React root + MemoryRouter, bridged Theme/Capabilities), `embedded.ts` (`useIsEmbedded`, `ownsShortcut`). |
| client/src/components/ToolRail/ | Chrome-style vertical tool rail: collapsed icons, hover/keyboard peek overlay, pin (persisted), drawer variant for narrow screens. |
| client/src/components/Tooltip/ | One app-wide tooltip (`TooltipLayer` + `tooltips.ts`): shows `data-tooltip` (or an icon button's `aria-label`) on hover after 450 ms, instantly when gliding between controls, on keyboard focus, and on long-press for touch. `data-tooltip=""` opts out. |
| client/src/components/SearchField/ | Shared search box: icon, input and clear/hint in a grid so the icon can never overlap the text; Escape clears. Used by every screen's search. |
| client/src/components/PillTabs/ | `usePillTabs` ref callback: sliding active indicator and edge fades for `.pill-tabs` rows; scrolls the active tab into view. |
| client/src/components/Sheet/ | Bottom sheet for phones: half/full snap points, drag handle with flick, Escape, keyboard-aware (visualViewport), focus in on open and back on close, Tab trapped at full height. Hosts the tool panel on narrow screens. |
| client/src/components/PageErrorBoundary/ | Catches a page that fails to render (usually its code could not be downloaded) and offers Reload; wraps routes in AppShell and the tool panel. |
| client/src/components/ThemeToggle/ | Glass light/dark switch with a circular View Transitions reveal (instant without support, in lite mode or with reduced motion). |
| client/src/context/ActiveContext.ts | False for a screen kept mounted but hidden (recent Workspace sections): `usePolling` pauses and shortcuts stand down. |
| client/src/routes/lazy_pages.ts | Code-split pages (Home, Agentic, Terminal, Hosting) with hover/focus/idle prefetch (skipped in lite mode); `with_retry` fetches failed page code once more. |
| client/src/screens/Agent/useUnmountSignal.ts | AbortSignal that aborts on unmount (stops `apiJob` polling when a chat page closes) and `is_abort`. |
| client/src/utils/lite_mode.ts | Lite effects mode (no blur/glow/long animations): Auto (low-memory, Save-Data or 2-core devices), Full or Lite from the menu; `data-lite` on `<html>`. |
| client/src/utils/api_request/ | Same-origin typed client API modules and upload request boundary; maps proxy/HTML errors to short messages, default GET timeout, `apiJob` for background jobs. |
| client/src/utils/connection_state.ts | App-wide reachability, shared poll backoff (`poll_delay`) used by `usePolling`. |
| client/src/components/ConnectionStatus/ | Header pill shown only while offline or the server is unreachable. |
| client/dist/ | Local Vite build output (git-ignored). Served when a React page is selected; missing → classic pages. |
| frontend_serving.py | Opt-in Vite manifest asset allowlist and public/admin entry closure. |
| skills/migration/ | Generated source inventory, parity matrix, test/divergence ledgers and lessons. |
| scripts/inventory_frontend.py | Generates legacy and client frontend inventories; static scan only. |
| scripts/audit_test_strength.py | Flags common weak/skipped assertions in frontend tests. |
| scripts/check_pr_rules.py | PR rules: `<type>-<short-name>` branch names with type `feat`, `fix`, `chore` or `refactor` (dash, never slash), code changes must update skills/docs/summary.md, new modules must be indexed in skills/. Label `no-docs-needed` skips the knowledge rules. Tests: tests/test_pr_rules.py. |
| scripts/build_client.sh | Builds `client/dist` when missing or stale into a staging folder, swapped in only on success (`--auto` never fails, `--force` always builds, `--detach` runs `--auto` in the background so start scripts never wait). |
| .github/workflows/ | `ci.yml` (Python + client checks), `pr-rules.yml` (scripts/check_pr_rules.py on every PR, re-run on label changes), `release.yml` (prebuilt bundle on `v*` tags). |
| .github/ISSUE_TEMPLATE/, .github/pull_request_template.md | Contributor issue forms and PR checklist. |
| scripts/check_commit_message.sh | commit-msg rule: rejects AI-agent attribution; enforces `myforever.requiredAuthor` when configured. |
| client/.husky/, client/.prettierrc.cjs | Pre-commit (Prettier, ESLint --fix, related Vitest via lint-staged) and commit-msg hooks; Prettier config. |
| scripts/preview_frontend.sh | Starts loopback-only UI preview with Vite. |
| tests/test_frontend_serving.py | Manifest allowlisting, React-default routing, legacy switch cookie/redirect and Basic Auth checks. |
| tests/test_cron_jobs.py | Cron schedules, missed runs, URL policy, runners and sandbox, store and history, scheduler catch-up, queue limits, recovery and stop, alerts, v6 migration and the HTTP routes. |
| docs/cron-jobs.md | Cron jobs guide: job types, schedules, catch-up, queue, alerts, safety, settings and the research behind the choices. |
| tests/test_smart_clipboard.py | Clipboard folders, pins, titles, search, bulk actions, retention, v4→v5 migration and organize routes. |
| tests/test_migration_inventory.py | Checks generated inventories and scanner behavior. |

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
| requirements-agent.txt | Optional pypdf requirement. Frontend package/build pipeline is being added under `client/`; no frontend package existed at baseline. |
| .gitignore | Excludes Shared user data, private config/state/logs and bytecode. |

## Tests and docs

test_platform.py covers routes/auth/files/DB/health/RAG; test_local_ai.py covers local model workflows; test_hosting.py covers deployment validation/lifecycle; test_dev_terminal.py covers PTY/tickets/reconnect; test_execution_engine.py covers controlled probes; test_server_logs.py covers redaction; test_termux_persistence.py covers supervisor policy; test_outage_recorder.py covers heartbeat, kill and pause detection and the Logs page outage sources; test_pty_host.py covers the shell host (restart survival, protocol, socket safety, supervision); test_handover.py covers zero-downtime hand-overs with two real servers under load, a shell through a hand-over, draining and supervisor decisions; test_deploy_command.py covers `myforever_service.sh deploy`/`restart`; test_jobs.py and test_backend_hot_paths.py cover background jobs and the S2 hot paths. Full tests live in tests/.

README.md is end-user setup; context.md is historical handoff; docs/ contains hosting/security/reliability reports. Verify historical claims before presenting them as current.

## Exclusions

assets/pdfjs/6.4.299/ and assets/xterm/ are vendored browser libraries with licenses, not authored business logic. shared/, local databases, configs, caches, model weights and logs are runtime data, not source.
