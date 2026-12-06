# Frontend

## Documents and navigation

- landing.html is the public root page with public feature copy, GitHub link and theme toggle.
- ui.html is the main admin workspace. Markup, CSS and JavaScript are colocated; it includes file management and tabs for Agent, chat, clipboard, optional direct hosting, logs, health, DB Explorer and Agentic Chat.
- hosting.html is a separate Host dashboard with direct subroutes for overview/create/list/details.
- dev.html is a separate terminal UI with vendored xterm 6 and fit addon, configurable scrollback/font/theme/cursor/extra keys, normal-buffer touch scrolling, copy/paste controls, fullscreen, mobile viewport fitting, deduplicated PTY resize and existing session reconnect handling. Its Resume Codex action runs `codex resume --all` from an idle online shell prompt so the operator can choose saved chats across working directories.
- main_navigation.html is inserted server-side at a marker in admin pages.

No frontend framework/router or build system is tracked. server.py maps direct URL paths to fixed HTML documents; hosting page JavaScript manages subroute history. Test direct navigation and refresh after route changes.

## State and APIs

Client state is vanilla JavaScript and DOM. ui.html uses fetch helpers for same-origin APIs. Browser HTTP Basic challenge/session behavior is the existing auth mechanism. Conversation data is SQLite-backed; theme/model preferences may use localStorage. dev.html keeps the terminal session ID in sessionStorage and gets connection tickets from the server. Never persist admin passwords/tokens in browser storage.

## Design

Reuse existing CSS tokens; preserve theme, mobile/tablet layouts, accessibility labels/focus and reduced-motion preferences. Live UI must reflect backend data, not hard-coded success. Local xterm/PDF.js assets are vendored and served from fixed paths.

## JavaScript checks

HTML documents contain inline scripts. If Node is available, extract script blocks to temporary files and run node --check. Do not add generated bundles; no build command exists.
