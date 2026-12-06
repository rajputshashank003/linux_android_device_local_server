# Old vs new behavior ledger

The legacy HTML remains authoritative. This document records observed comparisons only; it does not claim feature parity.

| Scope | Legacy behavior | React preview behavior | Status |
|---|---|---|---|
| Public landing | `landing.html` is public, theme-aware and introduces MyFile | React `client/index.html` uses the same storage key, theme colors, public/admin separation, and GitHub repository URL; copy/layout is only a preview implementation | Not parity-tested in a browser |
| Admin route | `/admin` serves authenticated `ui.html` | The opt-in `admin` selector serves a minimal review shell; existing APIs are not wired to it | Intentionally incomplete; do not enable as a production replacement |
| Hosting, Dev and remaining tabs | Existing pages and APIs remain in use | Unchanged, served from legacy documents | Not migrated |

No old-vs-new Playwright comparison has run. Phase 1 must provide the fixture server and parity recorder before a page is accepted for cutover.
