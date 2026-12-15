# MyForever project summary

Portable handoff for an AI coding agent. The checked-out repository is the source of truth; a live Termux server may run from another directory.

## Purpose and stack

MyForever (rajputshashank003/linux_android_device_local_server) is a self-hosted file workspace for Termux/Android and ordinary Python. Backend: Python 3 ThreadingHTTPServer in server.py. Frontend: React 18 + TypeScript + Vite client under `client/` is the default; the legacy vanilla pages remain and are selectable with `MYFOREVER_FRONTEND=legacy` or per browser via `/ui?mode=legacy`. Persistence: SQLite via app_db.py. Core dependencies are Python standard library; optional PDF extraction uses pypdf. The React + TypeScript frontend migration is tracked under `docs/frontend-revamp/`. `client/dist` is built locally (`scripts/build_client.sh`, run automatically by `run_myforever.sh` when Node is present) and is not committed; releases attach a prebuilt bundle. Android device verification of every React screen is still pending. `MYFOREVER_REACT_PAGES` is an optional per-page allowlist; see `skills/FRONTEND.md` for switch precedence.

## Architecture and files

- server.py: HTTP routes, Basic auth, mutation Origin checks, fixed-page serving, Shared operations and API dispatch.
- ui.html: main admin app, file stream and tabbed Agent/chat/clipboard/logs/health/DB/Agentic Chat features.
- landing.html: public root page. hosting.html serves Host routes. dev.html provides browser terminal. main_navigation.html is injected shared admin navigation.
- app_db.py: schema v1–v5; conversations/messages, indexed docs/chunks, settings, indexing jobs, hosted_apps, clipboard_items/clipboard_folders (smart clipboard: search, pins, titles, folders; docs/smart-clipboard.md). Default ~/.local/share/myforever/platform.sqlite3 via MYFOREVER_DB_PATH; keep outside shared/.
- agent.py: OpenRouter file agent. context_mentions.py: `@clipboard` mentions in agent chats (structured `mentions`, ranked at send time, secret-masked for OpenRouter after a title preview; docs/clipboard-mentions.md). local_ai.py: fixed GGUF model lifecycle and local inference. rag.py: local lexical index. agent_activity.py: bounded in-memory events.
- chat.py: in-memory authenticated WebSocket. dev_terminal.py: real PTY and one-use ticket WebSocket; reconnect replay is trimmed at clean boundaries with terminal modes restored, a fresh page reload shows no buffer warning, full-screen programs are asked to redraw, and output is pushed through a wake pipe instead of 100 ms polling (details: skills/modules/TERMINAL_AND_RELIABILITY.md). The React `/dev` terminal can show two panes side by side (own shell, xterm and socket each; shared session list; draggable `components/SplitPane` divider; one pane at a time with a switcher below 760 px), fits xterm at most once per frame and sends PTY resizes only after they settle, and supports taking a shell over from another tab (`takeover` ticket; the old tab is closed with 4004 and does not reconnect). It renders with WebGL when the device has a GPU (DOM fallback, Compatibility setting), scrolls by touch once per frame with momentum (wheel notches in full-screen programs like Codex), writes output once per frame with server flow control (`ack`, pause above 256 KiB unacknowledged), holds 1–2 row keyboard resizes while typing, and renews its auth lease by timer, clock check and server `renew` hint so active terminals are not closed with 1008. dev.html uses vendored xterm 6 with 12k default configurable scrollback, touch-buffer scrolling, scroll-to-latest, viewport-aware resize, local terminal settings, extra keys, and clipboard controls. assets/xterm is vendored renderer.
- hosting.py/hosting_registry.py/hosting_runtimes.py: local app controller, manifest preflight, constrained PRoot OCI and separate Node source deployment. PRoot is not kernel-isolated Docker.
- health.py, db_explorer.py, server_logs.py, reliability_state.py: metrics, redacted read-only DB inspection, logs, persistent reliability journal. The supervisor saves a heartbeat every 30 s and records outages (killed without a clean shutdown, or paused by Android for over 60 s) with the last known memory/network/tunnel state; the Logs page shows them as `outages`, journal events as `reliability`, the real supervisor log and the Android watchdog log.
- lan_host.py, lan_access.py, lan_network.py, mdns_advertise.py: Termux manager, local proxy, network discovery. Scripts include service manager, boot hook and optional JobScheduler fallback. Boot and scheduled recovery set `MYFOREVER_SKIP_CLIENT_BUILD=1` to prioritize backend startup.
- execution_engine/ is controlled diagnostics, not deployment management. tests/ contains unittest suite. docs/ contains operational/history reports.

## React tool sidebar

Admin pages have a Chrome-style tool rail (hover/keyboard peek, pin) that opens any tool (Files, Clipboard, Agentic, Terminal, Hosting, Health, Database) in a side panel beside the current page, split by a draggable WAI-ARIA divider (no new dependency). The panel renders the screen in its own React root and MemoryRouter (no iframe; CSP forbids framing), persists tool/side/location/width across the full-page navigations, and becomes a full-screen sheet at <= 760px. Embedded screens must not set the title or steal global shortcuts and size from the panel container. Details: skills/modules/FRONTEND_REACT.md "Tool sidebar, side panel and splitter".

## Route and security model

/ is public landing. /admin, /agentic, /host, /dev, APIs and file operations are server-side Basic-auth protected. Browser mutations also check same-origin metadata. /ws/chat is behind HTTP auth. /ws/dev separately requires authenticated one-use origin/session/purpose ticket (`connect`, `reauth`, `takeover`) and controller/auth leases. This is actual shell access as Termux user. /hosted routes have separate publication/origin logic. Never rely on frontend hiding or window.akret for backend authorization.

## Data and workflows

Shared file operations reject path traversal/symlinks and upload through bounded temporary writes. Agentic conversations are owner-scoped in SQLite; provider selection determines local vs external processing. RAG indexes selected Shared files. Hosting keeps private config/logs/runtime data separate from public metadata. Termux supervisor restarts managed children but cannot override Android force-stop or power/network loss.

## Development

Foreground local start: create shared/ if absent, then bash run_myforever.sh; visit http://127.0.0.1:8000/admin. Persistent Termux commands are in README and myforever_service.sh; do not start competing port 8000 servers.

Agent knowledge rule: skills/ is the index for finding code, never proof; verify in source before relying on any fact, and update the affected skills in the same PR. CI (`scripts/check_pr_rules.py`, `.github/workflows/pr-rules.yml`) enforces skills updates for code changes, skills entries for new modules, and `<type>-<short-name>` branch names (`feat-`, `fix-`, `chore-`, …; never `feat/`). Full suite: python -m unittest discover -s tests -q. Other checks: `python -m execution_engine.diagnostics`; Python `py_compile`; `bash -n myforever_service.sh myforever_android_watchdog.sh termux/boot/10-myforever.sh`; `python scripts/validate_knowledge.py`. For the staged client, run npm ci/format:check/typecheck/lint/test/build in `client/`; `npm ci` installs Git hooks that Prettier-format staged client files and reject AI attribution (and, where `myforever.requiredAuthor` is set, other authors) (skills/COMMITS_AND_FORMATTING.md).

## Frontend migration status

Migration baseline: origin/main `db902bfa`. Phase 0 recorded; inventory/ledger work and the initial opt-in client preview are in progress. The local preview currently contains a public landing shell and a non-functional admin review shell. See `docs/frontend-revamp/BASELINE.md`, `PLAN_DECISIONS.md`, `skills/migration/README.md`, and `skills/migration/TEST_LEDGER.md`. Migration defaults keep server-side Basic Auth, public landing separation, legacy serving until page gates, and vendored xterm/PDF.js. The Vite proxy must preserve browser Origin/Host; rewriting Origin would weaken CSRF checks.

## Architecture decisions and limitations

Preserve server-side auth, APIs, SQLite and user files. Local inference must not fall back to cloud. Missing measurements stay unavailable. PRoot shares host kernel and is not hostile-code isolation. Android can defer jobs and kill Termux; no guaranteed force-stop recovery. Updating a checkout does not imply a separate live app directory changed.

## Current state and handoff

The React full-revamp work is isolated in `.worktree-react-full-revamp` on branch `feat/react-full-revamp`, based on `origin/main` at PR #8 commit 100c511. The worktree contains uncommitted migration code; inspect `git status` before continuing. Existing checkout changes outside that worktree are preserved and not included. Read `AGENTS.md`, `skills/README.md`, and `skills/agents/UNIVERSAL_AGENT_INSTRUCTIONS.md` before changes, then only relevant skills. Update affected documentation and this summary with code changes.
