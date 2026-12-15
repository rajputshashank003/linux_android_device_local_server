# UI, connection and backend audit (baseline)

Baseline for the UI overhaul (branch `feat-ui-overhaul`), taken on `main` at `fede99c`. Every number and screenshot below comes from the isolated fixture servers, never from a real device:
- `client/e2e/run_fixture.py`: Vite dev server plus the Python API, for screenshots.
- A production-build fixture: the real Python server serving `client/dist` with temporary data, for performance.

`PERFORMANCE_REPORT.md` repeats the same measurements after the work.

## How it was measured
- **Screenshots and layout:** 14 pages × 10 viewports × 2 themes = 280 screenshots.
  - Pages: `/`, the eight `/admin` sections, `/agentic`, the three `/host` pages, `/dev`.
  - Widths: 280 (Galaxy Fold cover), 360, 390, 412, 673×841 (Fold open), 768, 1024, 1440, 1920, 2560.
  - Themes: light and dark.
  - Each page is checked automatically for horizontal overflow (elements past the viewport that no scroll container clips) and for console errors.
- **Performance:**
  - Playwright with Chrome on a Pixel 7 size viewport, CPU throttled 4×, 150 ms latency and 1.6 Mbit/s download.
  - Median of 3 cold loads per page, plus section switches inside `/admin`.
- **Backend:** mean of 5 calls per polled endpoint on a desktop machine. A phone is roughly 10–20× slower, so read these as relative costs.

## Layout and visual issues
| # | Where | Viewports | Issue |
|---|---|---|---|
| L1 | Logs (`/admin?section=logs`) | 280–412 | The page scrolls sideways. The header actions, meta line, filter pills and source select all run past the edge, about 527 px wide on a 390 px screen. |
| L2 | Health | 280 | The metric tiles overflow by about 15 px. |
| L3 | Workspace section tabs | ≤ 412 | Only 4 of 8 tabs are visible. The rest scroll with no visual hint, so Health, Logs, Direct Hosting and Database look missing. |
| L4 | Agent file search, inside the side panel | panel widths | The search icon sits on top of the placeholder text. |
| L5 | Agent file rows, inside the side panel | panel widths | The file name collapses to one letter ("C…") while the "Indexed · 86 chunks" badge takes the row. |
| L6 | Top navigation | ≤ 760 | The pills wrap to a second header row. On phones they take about 90 px before any content. |
| L7 | Tools in a side panel on mobile | ≤ 760 | A tool opens as a full-screen sheet that hides the page, so a tool can't be used next to the page on a phone. |
| L8 | Desktop at ≥ 1440 | 1440–2560 | Pages are fixed at a 1200 px content width. Large monitors get wide empty margins, and the Files table and Agent cards do not use the space. |
| L9 | Breakpoints | all | Seven different breakpoint sets across screens (760, 960/640, 900/560, 900/600, 860/560, 720, 380). Components therefore change layout at different widths on the same screen. |
| L10 | Icon buttons | all | Native `title` tooltips only, and none on touch. Several icon-only buttons in the terminal and tool panel give no hint. |
| L11 | Public landing `/` | 280 | A console 404 for a missing resource. |
| L12 | Fonts | all | Tokens name Inter and JetBrains Mono, but no font is loaded, so the result differs per platform. Intended: the system stack. |

## Interaction and connection issues
| # | Issue | Evidence |
|---|---|---|
| C1 | Proxy error pages show as raw HTML on about 9 screens and in the terminal overlay. | `apiRequest` turns any non-JSON error body into `Error.message` (`client/src/utils/api_request/utils.ts`). |
| C2 | Requests have no default timeout, so a hung request freezes a panel until Cloudflare gives up after about 100 s. | Pollers keep an `inFlight` guard. Only the terminal API sets a timeout. |
| C3 | Pollers retry at full speed during an outage, with no backoff or jitter. | `usePolling` |
| C4 | The clipboard editor and library both poll history every 2.5 s, about 48 requests a minute. | `ClipboardSection` mounts both hooks. |
| C5 | Every primary-nav and tool-rail click is a full page reload. | `AppShell` uses plain `<a>` links. |
| C6 | Workspace sections remount and refetch on each switch, so a skeleton flashes every time. | `key={section.key}` |
| C7 | The chat WebSocket has no keepalive, so Cloudflare's 100 s idle limit closes it repeatedly. | `chat.py` |
| C8 | A terminal send timeout ends the connection without a close frame, so the client always sees 1006. After a mobile drop, a half-open socket keeps the controller lease for up to 45 s, which shows a false "busy". | `dev_terminal.py` |
| C9 | AI requests can run longer than Cloudflare's 100 s origin limit (local inference up to 300 s, OpenRouter 70 s), so a slow answer shows a 524 page. | `local_ai.INFERENCE_TIMEOUT`, `agent.py` |
| C10 | Shells live inside the server process, so every backend restart ends every terminal session. | `dev_terminal.MANAGER` |

## Backend hot paths
| # | Issue |
|---|---|
| B1 | Every request appends to the audit log under one global lock, so request threads queue on file I/O. |
| B2 | `/api/health` and `/api/logs` re-parse every rotated audit file (up to about 12 MiB) on every poll. |
| B3 | `/api/local-ai/status` can scan every `/proc/*/cmdline`. It is called by status, memory metrics and health. |
| B4 | Each SQLite call opens a new connection, re-runs three PRAGMAs and two `chmod` calls. |
| B5 | The supervisor restarts the server after three slow readiness probes (3 s timeout), even when the server is only busy. |
| B6 | No compression for JSON or static assets. The admin entry is 659 KB uncompressed. |
| B7 | HTTP/1.0, so every API call opens a new loopback connection from cloudflared. |

## Baseline numbers
Production build sizes (uncompressed / gzip, from Vite):

| File | Size |
|---|---|
| `admin-*.js` | 392 KB / 118 KB |
| `index-*.js` (shared vendor) | 154 KB / 49 KB |
| `landing-*.js` | 15 KB / 5 KB |
| `admin-*.css` | 105 KB / 18 KB |
| `landing-*.css` | 14 KB / 3 KB |

The server serves these **uncompressed**, so a phone downloads the left-hand size.

Cold load, median, on the throttled phone profile:

| Page | Load (ms) | Transferred |
|---|---|---|
| `/` | 1497 | 203 KB |
| `/admin` | 3985 | 659 KB |
| `/admin?section=clipboard` | 3991 | 659 KB |
| `/agentic` | 3998 | 659 KB |
| `/dev` | 3997 | 659 KB |

Section switch inside `/admin` (4× CPU), from click until content shows without skeletons:

| Section | Time (ms) |
|---|---|
| Clipboard | 144 |
| Health | 120 |
| Logs | 206 |
| Agent | 128 |
| Files | 129 |
| Clipboard again | 120 |

Polled endpoints on a desktop machine (mean of 5 calls):

| Endpoint | Time | Body |
|---|---|---|
| `/api/health` | 35 ms | 3 KB |
| `/api/logs?limit=500` | 32 ms | 106 KB, every 5 s while following |

Every other polled endpoint took 1–2 ms on the desktop.

## Baseline test results
| Suite | Result |
|---|---|
| Python | 335 tests: 334 pass, 11 skipped. 1 known macOS-only failure (`test_saved_managed_process_can_be_adopted_and_stopped_safely`). |
| Client | typecheck, lint, 384 unit tests: pass |
| e2e (Chrome) | 17 of 18 pass. The known flaky one is `dev terminal starts and attaches a real PTY when available` on mobile. |
