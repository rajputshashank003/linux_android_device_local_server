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
| TERMUX_LAN_BIND_ADDRESS, TERMUX_LAN_INTERFACE | Optional LAN proxy address/interface selection. |
| ~/.config/myforever/server_password | Example private password file managed by service script. |
| ~/.config/myforever/openrouter_key | Optional provider key. |
| ~/.config/cloudflared/token | Existing tunnel credential; do not inspect or copy. |
| ~/.config/myforever/direct-hosting/ | Optional direct Caddy/config/PID/log/DNS state. |
| ~/.local/share/myforever/ | Default SQLite, models and private hosting runtime data. |
| ~/.local/state/myforever/ | Logs, supervisor journal, runtime state. |

Inspect source/deployment overrides before operational use. Never print secret file contents or full environment values.


## React frontend page selector (development only until migration gates pass)

`MYFOREVER_REACT_PAGES` is a comma-separated opt-in selector: `landing`, `admin`, `host`, and `dev`. It defaults to empty, which serves legacy HTML. `landing` selects the public React root; `admin` selects `/admin`, `/admin/login`, and `/agentic`; `host` selects hosting routes; `dev` selects `/dev`. React assets require a committed `client/dist` manifest. This migration is incomplete, so do not enable these pages in production as a replacement. See `skills/modules/FRONTEND_REACT.md`.
