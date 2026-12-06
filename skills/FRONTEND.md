# Frontend

## Documents and navigation

- landing.html is the public root page with public feature copy, GitHub link and theme toggle.
- ui.html is the main admin workspace. Markup, CSS and JavaScript are colocated; it includes file management and tabs for Agent, chat, clipboard, optional direct hosting, logs, health, DB Explorer and Agentic Chat.
- hosting.html is a separate Host dashboard with direct subroutes for overview/create/list/details.
- dev.html is a separate terminal UI with vendored xterm 6 and fit addon, configurable scrollback/font/theme/cursor/extra keys, normal-buffer touch scrolling, copy/paste controls, fullscreen, mobile viewport fitting, deduplicated PTY resize and existing session reconnect handling.
- main_navigation.html is inserted server-side at a marker in admin pages.

A staged React 18 + TypeScript + Vite client now exists in `client/`; legacy pages remain the behavior oracle and serving default. The current React entries are preview shells, not a complete feature migration. `server.py` maps direct URL paths to fixed pages and `frontend_serving.py` validates the opt-in manifest-backed assets. Hosting page JavaScript continues to own its subroute behavior until that screen is migrated. Test direct navigation and refresh after route changes.

## State and APIs

Client state is vanilla JavaScript and DOM. ui.html uses fetch helpers for same-origin APIs. Browser HTTP Basic challenge/session behavior is the existing auth mechanism. Conversation data is SQLite-backed; theme/model preferences may use localStorage. dev.html keeps the terminal session ID in sessionStorage and gets connection tickets from the server. Never persist admin passwords/tokens in browser storage.

## Design

Reuse existing CSS tokens; preserve theme, mobile/tablet layouts, accessibility labels/focus and reduced-motion preferences. Live UI must reflect backend data, not hard-coded success. Local xterm/PDF.js assets are vendored and served from fixed paths.

## JavaScript checks

For legacy inline scripts, extract blocks to temporary files and run `node --check`. For the React client run `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` in `client/`. The committed `client/dist` output is checked for freshness. Do not treat build success as behavior parity.

For migration-specific component, routing, and serving rules, see [modules/FRONTEND_REACT.md](modules/FRONTEND_REACT.md).
