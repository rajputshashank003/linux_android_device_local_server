# React frontend migration

The React 18 + TypeScript + Vite frontend is the default interface. The vanilla pages are kept, unchanged, as the switchable "classic interface" and remain the behavior reference when porting details.

## Client layout and state

- `client/index.html` is the public Vite entry and mounts only `Landing`; `client/admin.html` mounts the authenticated app router.
- `client/src/App.tsx` contains the routes. The Python server still decides which fixed route serves the React admin document.
- Theme and capabilities are shared contexts. HTTP Basic Authentication remains the server auth mechanism; there is no client credential/token store.
- Styling: CSS-variable tokens in `client/src/styles/tokens.css` (light default, `[data-theme='dark']` overrides), shared primitives in `styles/components.css` (`.button`, `.card`, `.pill-tabs`, `.badge`, `.notice`, `.modal`, …) and one prefixed stylesheet per screen (`ws-`, `sys-`, `db-`, `host-`, `term-`, `agent-`, `ac-`, `land-`). Never hardcode colours; dark mode must come from tokens. Shared UI: `components/AppShell`, `GlobalMenu`, `Modal`, `Dialog/DialogContext` (`useDialog().confirm/prompt`, never `window.confirm`), `utils/format.ts`.
- Workspace (`/admin?section=…`): `Workspace.tsx` picks a section (files, agent, clipboard, chat, health, logs, direct, database) filtered by capabilities; Files/Clipboard/Chat live in `Workspace/components/*` with hooks in `Workspace/hooks/*`. The clipboard is an editor (`ClipboardEditor`, `hooks/useClipboard.ts`: current entry from the history response's `current`, Clear button, unsaved/focused text never overwritten) plus a Library (`ClipboardLibrary`, `hooks/useClipboardLibrary.ts`, `hooks/useSelection.ts`): views All/Pinned/Unfiled/folders, debounced server-side search with `Highlight`, sort, inline titles, `ClipboardMenu` move/pin/delete, `ClipboardBulkBar`, optimistic updates with rollback. Styles in `components/Clipboard/Clipboard.css` (tokens only). See [smart clipboard](../../docs/smart-clipboard.md).
- Agent section: `Agent.tsx` + `useAgent.ts`, `useAgentAsk.ts`, `useAgentFiles.ts`, `useLocalModel.ts`, `useModelSelection.ts` and `components/` (FilePicker, ModelCard, LocalModelCard, RecoveryPanel, OptimizationReport, LogsModal, AskPanel). Agentic Chat (`/agentic`): `AgenticChat.tsx` with `useAgenticChat`, `useConversations`, `useAgenticModels`, `useActivity`, `useMemoryMetrics` and `components/`. Both call the Agent, Local AI and RAG APIs through `api_request/agent.ts`.
- Dev terminal (`/dev`): `DevTerminal.tsx` + `useDevTerminal.ts`; `connection.ts` (one socket, replay cursors, backoff), `keepalive.ts`, `protocol.ts`, `useXterm.ts`. Input is sent in 16 KiB UTF-8-safe chunks; the server queues PTY input so pastes are never dropped. A `notice` with `reset: true` clears the screen (`onReset`) before the server's trimmed replay.
- Hosting: `HostingOverview`, `HostingNew`, `HostingExisting`, `HostingDetails`, sharing `HostingOverview/common/`. Do not name a client folder `shared/`: the root `.gitignore` ignores it.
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
