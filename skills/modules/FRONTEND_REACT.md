# React frontend migration conventions

This is the current staged migration contract. The vanilla HTML pages remain the behavior oracle and production default until each route passes parity and security review.

## Client layout

- `client/index.html` is the public Vite entry; `client/admin.html` is the authenticated admin entry.
- `client/src/App.tsx` owns admin route composition; `main.tsx` mounts it. `landing-main.tsx` mounts only the public screen.
- Global context is limited to shared concerns. Theme uses the existing `myforever-theme` storage key. There is no user/JWT AuthContext: the Python server's HTTP Basic challenge remains authentication.
- Each major screen uses `<Screen>.tsx`, `use<Screen>.ts`, `context.ts`, and focused `components/`. Screen hooks own state and API/business logic; children use a typed, guarded screen context.
- Backend access goes through `src/utils/api_request/`. Same-origin credentials are used. Do not add bearer tokens, store passwords, or bypass 401/403 behavior.

## Server and routing

`frontend_serving.py` maps fixed public/admin entries and allowlists output files from Vite's manifest. `MYFOREVER_REACT_PAGES` is opt-in and empty by default. Only `landing` and `admin` are wired in the current slice; hosting and Dev routes remain legacy. Admin page requests and admin-only asset requests still require Basic Authentication. Do not add a catch-all route or serve arbitrary paths.

## Verification rules

- Verify source contracts before porting. Legacy timings, limits, messages, focus behavior, storage keys and stale-response guards are observable requirements.
- Do not remove source-coupled Python assertions before replacement behavior tests land in the same change.
- Compare old and new behavior with isolated fixtures; never use production files or DB for destructive tests.
- Formatting is Prettier's job; the pre-commit hook formats staged files and CI runs `npm run format:check` ([rules](../COMMITS_AND_FORMATTING.md)).
- `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, Python tests and knowledge validation are required for frontend slices.
- Do not claim parity or Android verification from a successful build.

## Security and common mistakes

- The admin preview shell is intentionally disconnected from private APIs. Do not enable it for production as a complete admin UI.
- Never rewrite request `Origin` in the Vite proxy: the backend checks same-origin mutations and terminal socket origins.
- No `dangerouslySetInnerHTML`. Render untrusted strings as text; validate and constrain links.
- Public chunks must be only the public entry's manifest closure. Check the manifest after build.
- Do not import admin screens into the public entry. Do not expose private API responses, diagnostics or user data on the public page.
- Preserve legacy behavior over personal preference; security and Termux constraints override copied CostOp patterns.
