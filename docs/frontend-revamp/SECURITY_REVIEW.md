# Frontend migration security review

## Reviewed design

- Existing Python Basic Authentication remains the authority. No JWT, password storage, fake login endpoint, or frontend-only gate was added.
- React is the default; the legacy pages remain selectable server-wide (`MYFOREVER_FRONTEND=legacy`) or per browser (`/ui`, HttpOnly SameSite=Lax cookie, authenticated, redirect target allowlisted so it is not an open redirect).
- React static assets are served only when present in the Vite manifest. Public assets are limited to the `index.html` import closure; admin-only assets require Basic Authentication.
- Asset paths are URL-decoded, reject traversal and backslashes, must exactly match a manifest member, and are resolved beneath `client/dist`.
- Public UI uses no private data and makes no backend requests. The local admin preview shell is also not connected to APIs.
- The Vite server binds to loopback by default. The mutation Origin/Host check is not bypassed by rewriting request headers.

## Dependency audit

`npm audit --audit-level=high` on the pinned client lockfile reported **0 vulnerabilities** after updating Vite, React Router, ESLint/TypeScript-ESLint, and Vitest to patched compatible releases. The first audit found issues in the initial draft versions; those packages were upgraded, then a fresh `npm ci` and audit were run. This audit covers the npm dependency graph only, not vendored assets, Python packages, the public production service, or a penetration test.

## Not yet verified

- Browser Basic-auth propagation to production-built module chunks has only automated HTTP coverage, not real Chrome/device verification.
- WebSocket and all admin API security remain covered by the existing backend suite; this React slice does not migrate their clients.
- No production penetration test is claimed.
