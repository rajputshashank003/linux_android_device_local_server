# Configuration

Names and purposes only; never document values of secrets.

| Setting/path | Purpose |
|---|---|
| MYFOREVER_BIND_ADDRESS | HTTP bind address; default 0.0.0.0. |
| TERMUX_SERVER_PASSWORD | Basic Auth password, if provided explicitly. |
| TERMUX_SERVER_PASSWORD_FILE | Private password file; source validates regular file, no symlink, mode 0600, size and non-empty UTF-8. |
| MYFOREVER_DB_PATH | SQLite file path; must stay outside Shared. |
| OPENROUTER_API_KEY | Optional key; private config file is preferred for persistence. |
| MYFOREVER_OPTIONAL_JOB_MIN_MEMORY_MB | Low-memory guard for optional indexing; default 256 MiB, clamped 128–1024. |
| PREFIX, HOME, SHELL, PATH, TMPDIR | Termux process/shell environment. |
| MYFOREVER_HOSTED_APPS_ORIGIN, MYFOREVER_ADMIN_ORIGIN | Optional separate origins for published apps; see hosting.py and docs/security-hosted-app-origins.md. |
| MYFOREVER_PUBLIC_URL | Supervisor public reachability probe; this device-side probe is not independent external verification. |
| MYFOREVER_HEALTH_INTERVAL_SECONDS | Health polling interval, bounded 10–300 seconds. |
| MYFOREVER_HEALTH_FAILURE_THRESHOLD | Consecutive failures before managed backend recovery, bounded 2–10. |
| MYFOREVER_LOW_MEMORY_WARNING_MB | Supervisor memory warning threshold. |
| MYFOREVER_HANDOVER | `0` turns zero-downtime hand-over restarts off (stop-then-start as before). |
| MYFOREVER_DRAIN_SECONDS | How long a stopping server finishes requests in progress; default 15, clamped 1–60. |
| MYFOREVER_JOB_DRAIN_SECONDS | How long a stopping server keeps finishing background AI answers (no longer holding the port); default 600, clamped 0–900. |
| MYFOREVER_READY_FILE | Internal: set by the supervisor on the server it starts for a hand-over. |
| MYFOREVER_CRON | `0` turns cron scheduling off (jobs and history stay readable). |
| MYFOREVER_CRON_WORKERS | Cron runs at a time; default 2, clamped 1–4. |
| MYFOREVER_STATE_DIR | State folder (default `~/.local/state/myforever/`); also holds `cron-scheduler.lock`, which makes one server per machine run cron jobs. |
| TERMUX_LAN_BIND_ADDRESS, TERMUX_LAN_INTERFACE | Optional LAN proxy address/interface selection. |
| ~/.config/myforever/server_password | Example private password file managed by service script. |
| ~/.config/myforever/openrouter_key | Optional provider key. |
| ~/.config/cloudflared/token | Existing tunnel credential; do not inspect or copy. |
| ~/.config/myforever/direct-hosting/ | Optional direct Caddy/config/PID/log/DNS state. |
| ~/.local/share/myforever/ | Default SQLite, models and private hosting runtime data. |
| ~/.local/state/myforever/ | Logs, supervisor journal, runtime state. |

Inspect source/deployment overrides before operational use. Never print secret file contents or full environment values.


## Choosing the interface (React default, legacy switch)

React serves every page by default. The legacy HTML pages (`landing.html`, `ui.html`, `hosting.html`, `dev.html`) are kept unchanged as the "classic interface" and can be selected at any time:

| How | Scope | Effect |
|---|---|---|
| `MYFOREVER_FRONTEND=legacy` | whole server | Legacy pages by default (`react` or unset = React). |
| `/ui?mode=legacy` / `/ui?mode=react` (menu items in both UIs) | one browser | Sets the HttpOnly `myforever_ui` cookie (1 year) and redirects to an allowlisted `next` page. |
| `/ui?mode=default` | one browser | Clears the cookie; the server default applies again. |
| `MYFOREVER_REACT_PAGES=landing,admin,host,dev` | whole server | Explicit staged allowlist (set but empty = all legacy). Overrides `MYFOREVER_FRONTEND`; the browser cookie still wins. |

Precedence: browser cookie, then `MYFOREVER_REACT_PAGES` (when set), then `MYFOREVER_FRONTEND`. If the local `client/dist` build is missing, the server falls back to the legacy pages instead of failing.

Start scripts (`run_myforever.sh`, `start_myserver.sh`, `myforever_service.sh start`) start the server first and then run `scripts/build_client.sh --detach`, which builds a missing or stale `client/dist` in the background (log `client-build.log` in `$MYFOREVER_STATE_DIR`, default `~/.local/state/myforever`). The build is written to a temporary folder and swapped in only on success; the server re-reads the manifest, so the new interface appears on the next page load.

`MYFOREVER_SKIP_CLIENT_BUILD=1` skips that build entirely (useful on devices without Node.js or when a prebuilt `client/dist` from a release is in place). The Termux boot hook and Android JobScheduler recovery script set it automatically so a Node/Vite build cannot compete with recovery of the core server. React assets are built separately during deployment; if the bundle is missing, the backend can serve the classic UI fallback.
