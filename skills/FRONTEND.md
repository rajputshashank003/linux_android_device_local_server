# Frontend

## Current architecture

The project has the legacy HTML/CSS/JavaScript frontend and an in-progress React 18 + TypeScript + Vite client under `client/`. The React client is served by default for landing, admin workspace (files, clipboard, chat, agent, health, logs, cron jobs, direct hosting, database), Agentic Chat, hosting and the Dev terminal. Styling uses CSS-variable tokens in `client/src/styles/tokens.css` with a `[data-theme='dark']` override; never hardcode colours. Every admin page has a tool rail (left) that opens Files, Clipboard, Agentic, Terminal, Hosting, Health or Database in a resizable side panel next to the page (draggable, keyboard-accessible divider; open tool, side, width and pin persisted in localStorage; full-screen sheet on narrow screens). Screens that can be embedded must follow the embedded-screen rules in FRONTEND_REACT.md. Read [`modules/FRONTEND_REACT.md`](modules/FRONTEND_REACT.md) and [`migration/README.md`](migration/README.md) before frontend changes.

Legacy pages: `landing.html` public root; `ui.html` file workspace and tabs; `hosting.html` deployment UI; `dev.html` vendored-xterm PTY terminal; `main_navigation.html` shared menu injected by the server. Interface switch: the React client is the default. The legacy pages are kept unchanged and can be restored at any time: server-wide with `MYFOREVER_FRONTEND=legacy`, per browser with `/ui?mode=legacy` (or `/ui?mode=react`, `/ui?mode=default`; optional `next=` path, allowlisted), which sets the HttpOnly `myforever_ui` cookie. `MYFOREVER_REACT_PAGES` (comma list of landing,admin,host,dev) remains an explicit allowlist; set but empty means all legacy. Precedence: cookie, then `MYFOREVER_REACT_PAGES`, then `MYFOREVER_FRONTEND`. If `client/dist` is missing the server falls back to the legacy page. Logic lives in `frontend_serving.py`.

## API and authentication

The React client centralizes HTTP in `client/src/utils/api_request/`. Basic Authentication is provided by the browser/server; do not store credentials, create fake tokens, or replace server authorization with route guards. Keep same-origin mutation and WebSocket checks intact. Never render untrusted API text as HTML.

## Verification

For legacy inline JavaScript, extract scripts and run `node --check`. For the client, run `npm ci`, `npm run format:check`, `npm run typecheck`, `npm run lint`, `npm test -- --run`, and `npm run build` in `client/`; run Python tests and `scripts/validate_knowledge.py` for relevant changes. Run browser/device checks only on supported, available tooling and report actual results. A successful build is not behavior parity.
