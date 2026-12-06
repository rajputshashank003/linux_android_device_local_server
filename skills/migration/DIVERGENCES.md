# Intentional behavior divergences

No divergence is approved merely because it is listed here. Legacy behavior remains the default unless a row has explicit rationale and replacement tests.

| ID | Difference | Evidence | Decision | Test |
|---|---|---|---|---|
| L1 | OpenRouter model prefix slicing appears to remove 10 characters from an 11-character prefix in a legacy path. | `ui.html` model selection logic; inspect the exact branch before port. | Deferred; preserve until separately reviewed. | Not started |
| L2 | Legacy folder navigation writes `/?path=…`, but root reload serves public landing. React folder URLs will use `/admin?path=…` so refresh stays in the admin workspace. | `ui.html` `setLocation`; `server.py` root/admin routing. | Approved by user instruction to make needed choices; React-only change and parity difference. | Not started |
| L3 | `leaveHostingRoute()` is called but appears undefined. | `ui.html` route transitions. | Deferred; do not silently repair. | Not started |
| L4 | RAG completion fetches agent files into an unused variable and renders prior state. | `ui.html` `pollRag`. | Deferred; preserve until separately reviewed. | Not started |
| L5 | Local optimization writes into a recovery panel without unhiding it. | `ui.html` optimization handler. | Deferred; preserve until separately reviewed. | Not started |
| L6 | Escape does not close RAG/attachment dialogs. | `ui.html` key handling. | Deferred; preserve until separately reviewed. | Not started |
| L7 | Agent refresh handler is assigned twice; later assignment wins. | `ui.html` event bindings. | Port effective observed behavior; do not run both handlers. | Not started |
| L8 | Some hosting/log CSS appears unused in `ui.html`. | `ui.html` styles. | Deferred; do not remove during migration. | Not started |
| L9 | `dev.html` does not apply shared theme on initial load. | `dev.html` theme initialization. | Deferred until device/theme review. | Not started |
| L11 | The React landing page (`client/`) is a new design, not a pixel/behaviour port of `landing.html`: different copy and sections, and no hosting text. | `client/src/screens/Landing/`, `landing.html`. | Preview only; it must not be enabled in production until its own parity review. | `Landing.test.tsx` (content), no parity scenario yet |
| L12 | React theme toggle matches legacy (flip the resolved theme, save only on click). The React admin preview adds a theme button that the legacy admin page places in its menu. | `ThemeContext.tsx`, `landing.html`. | Approved for preview. | `ThemeContext.test.tsx` |
| L10 | LAN proxy health behavior expects a 401 at root although root now returns 200. | `lan_host.py`. | Out of frontend scope; separate operations issue. | Not started |
