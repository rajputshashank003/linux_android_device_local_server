# Frontend migration architecture

## Existing system (oracle)

The Python standard-library `ThreadingHTTPServer` in `server.py` owns routes, HTTP Basic Authentication, mutation Origin checks, SQLite/API dispatch and fixed HTML page serving. `ui.html` contains the file workspace and hidden tab panels in one document. `hosting.html` has a small browser router; `dev.html` owns xterm and the real PTY WebSocket UI. `landing.html` is public. Shared navigation is injected into selected fixed pages. Xterm and PDF.js are served from exact allowlists; there is no generic static serving or SPA fallback.

SQLite is managed by `app_db.py`. Conversation history, hosting metadata and document index data are private local records. The frontend must not reinterpret the conversation owner identifier as authentication. The Dev terminal is an actual Termux-user shell, protected by HTTP Basic on ticket APIs and a separate one-use ticket/origin WebSocket protocol.

## Target (incremental strangler)

- `client/` owns React 18 + TypeScript + Vite source and tests.
- `client/dist/` is local build output and is not committed (see PLAN_DECISIONS D1). `scripts/build_client.sh` builds it; CI builds it before the Python tests; tagged releases attach a prebuilt bundle.
- Public `index.html` is a separate Vite entry. Authenticated `admin.html` is the entry for existing admin routes. Landing dependencies must not import admin screens or API clients.
- The server's explicit allowlisted routes remain the only page paths. No catch-all is added. An empty `MYFOREVER_REACT_PAGES` selects legacy pages; page-by-page opt-in selects React only after rehearsal.
- Build manifest files map to safe relative paths under `client/dist`. Public assets are only the landing entry's dependency closure. Admin chunks and manifest data stay Basic-auth protected. Admin route closures must include lazy chunks.
- Existing server CSP, `no-store` page behavior, API routes, Basic Auth, CSRF defenses, WebSocket protocols, database, operations scripts and Termux deployment remain unchanged except explicit, tested static-page serving.

## Frontend layers

`src/screens/<Screen>/` follows a strict four-part pattern: `<Screen>.tsx` is a thin provider/layout wrapper; `use<Screen>.ts` owns state, requests, validation, handlers and effects; `context.ts` defines a typed context and guard; `components/` contains focused children that consume context, not duplicated API logic.

Only truly shared state belongs in Theme/Capabilities contexts. All HTTP goes through typed domain clients backed by one request utility. Native WebSocket logic remains a separate helper; HTTP request configuration does not authenticate a WebSocket automatically.

## Security note: local Vite proxy

The development server must bind loopback only. Preserve the browser's original `Host` and `Origin` when proxying to Python. Do not rewrite an attacker Origin to make it look same-origin. Test normal and hostile origins for HTTP mutations and WebSocket paths (`/ws/chat`, ticket issuance and `/ws/dev`). Production static serving remains separately allowlisted.
