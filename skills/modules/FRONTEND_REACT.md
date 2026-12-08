# React frontend migration

The React 18 + TypeScript + Vite frontend is the default interface. The vanilla pages are kept, unchanged, as the switchable "classic interface" and remain the behavior reference when porting details.

## Client layout and state

- `client/index.html` is the public Vite entry and mounts only `Landing`; `client/admin.html` mounts the authenticated app router.
- `client/src/App.tsx` contains the routes. The Python server still decides which fixed route serves the React admin document.
- Theme and capabilities are shared contexts. HTTP Basic Authentication remains the server auth mechanism; there is no client credential/token store.
- The Agent screen now uses `Agent.tsx`, `useAgent.ts`, `context.ts`, and `components/AgentPanel.tsx`; it calls the existing Agent, Local AI and RAG APIs through `api_request/agent.ts`. It supports provider/model selection, selected-file limits, safe markdown display, file tags, local-model actions/status, RAG index actions, real download progress/status polling, memory optimization diagnostics, model lifecycle controls, and actionable local-model readiness feedback. This is an active migration implementation, not proof of complete legacy parity.
- Screen areas use `<Screen>.tsx`, `use<Screen>.ts`, `context.ts`, and `components/` to varying degrees. Audit existing screens before adding another implementation; some legacy workspace areas currently share the Workspace screen and are not yet in the required independent-screen pattern.
- Backend HTTP requests should use `client/src/utils/api_request/`; `utils.ts` is the only approved fetch/XHR boundary. Never add Axios, bearer tokens, passwords in storage, or `dangerouslySetInnerHTML`.

## Routes and serving

React is the default for every page. `MYFOREVER_FRONTEND=legacy` makes the legacy pages the server default, `/ui?mode=legacy|react|default` switches one browser (HttpOnly `myforever_ui` cookie), and `MYFOREVER_REACT_PAGES` remains an explicit per-page allowlist (`landing`; `admin` = `/admin`, `/admin/login`, `/agentic`; `host` = `/host`, `/host/new`, `/host/existing`, `/deployed/<safe-id>`; `dev` = `/dev`). See CONFIGURATION.md "Choosing the interface". Navigation between areas uses full page loads (`<a href>`), so the server decides per page. Other route paths remain fixed and are not SPA fallbacks.

`frontend_serving.py` serves only manifest-listed assets with an allowlisted extension. Public unauthenticated static access is limited to the public landing entry's manifest closure, and only when `landing` is enabled. Admin pages/assets still require HTTP Basic auth. Vite's `/api` and `/ws` proxies use `changeOrigin: false`; never rewrite Origin or Host because the backend validates same-origin mutations and terminal sockets.

## Behavior, security and verification

- Compare request shapes, response behavior, storage keys, timing, text, focus, keyboard behavior and route refresh against the legacy HTML before cutover.
- Preserve backend route/auth contracts. A frontend route guard is not server authorization.
- Preserve vendored xterm/PDF.js paths. Terminal reconnect must use the real PTY ticket protocol and must not create additional shells on reattach.
- Do not delete source-coupled tests before behavior-level replacements are implemented and recorded in `skills/migration/TEST_LEDGER.md`.
- `scripts/inventory_frontend.py` is a static locator, not proof of functional parity. The current `PARITY_MATRIX.md` contains unmapped rows; do not call the matrix complete.
- Browser/mobile behavior has not been verified on Android in this environment. Do not infer device parity from typecheck/build.
