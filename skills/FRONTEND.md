# Frontend

## Current architecture

The project has the legacy HTML/CSS/JavaScript frontend and an in-progress React 18 + TypeScript + Vite client under `client/`. The legacy pages remain the production/default behavior oracle. The React client has a public landing entry and an authenticated admin entry with workspace, hosting, Database, Agentic Chat, and Dev terminal implementation work; this is not yet full parity or approved cutover. Read [`modules/FRONTEND_REACT.md`](modules/FRONTEND_REACT.md) and [`migration/README.md`](migration/README.md) before frontend changes.

Legacy pages: `landing.html` public root; `ui.html` file workspace and tabs; `hosting.html` deployment UI; `dev.html` vendored-xterm PTY terminal; `main_navigation.html` shared menu injected by the server. The React server switch is opt-in and empty by default.

## API and authentication

The React client centralizes HTTP in `client/src/utils/api_request/`. Basic Authentication is provided by the browser/server; do not store credentials, create fake tokens, or replace server authorization with route guards. Keep same-origin mutation and WebSocket checks intact. Never render untrusted API text as HTML.

## Verification

For legacy inline JavaScript, extract scripts and run `node --check`. For the client, run `npm ci`, `npm run format:check`, `npm run typecheck`, `npm run lint`, `npm test -- --run`, and `npm run build` in `client/`; run Python tests and `scripts/validate_knowledge.py` for relevant changes. Run browser/device checks only on supported, available tooling and report actual results. A successful build is not behavior parity.
