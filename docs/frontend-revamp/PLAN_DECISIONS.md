# Frontend migration decisions

These are the conservative defaults selected to make progress after the user asked the agent to make the needed choices. The legacy UI remains the behavioral oracle; none of these decisions authorizes changing the live server.

| ID | Decision | Rationale / constraint |
|---|---|---|
| D1 | Commit `client/dist/`; CI rebuilds and checks freshness. | Production Termux can serve built assets without installing Node or compiling on the tablet. Generated output is limited to the reviewed frontend bundle. |
| D2 | Use `client/`. | Matches the requested CostOp architecture and keeps frontend tooling separate from Python modules. |
| D3 | Preserve MyForever's existing design tokens, themes, and visual identity. | Architecture is being migrated; product styling is not being redesigned. |
| D4 | Use separate Vite entries: public `index.html` and authenticated `admin.html`. | `/` must remain public while all admin pages and APIs retain Basic Auth. |
| D5 | Keep legacy behavior by default. Approve only `/admin?path=` for React file navigation so folder reload works; track L1 and L3-L9 as deferred divergences. | Avoid silently fixing unrelated legacy quirks. The route behavior will be parity-tested and listed as an intentional divergence. |
| D6 | Replace source-coupled assertions only in the same PR as their behavior-level replacement. | Preserve assertion intent and keep legacy tests active until each page's cutover rehearsal. |
| D7 | Add CI for Python, knowledge validation, frontend typecheck/lint/test/build, build freshness, and parity checks as each becomes available. | Reproducible checks are necessary. Device-only checks must not appear automated. |
| D8 | Keep the existing vendored xterm and PDF.js assets. | Avoid unnecessary asset churn and preserve current licensing/version management. |

## Security correction to the supplied plan

The Vite development proxy must **preserve** incoming browser `Origin` and `Host`. Rewriting `Origin` to the backend target would make cross-site requests appear same-origin to MyForever's mutation defense. Keep the dev server loopback-only and test legitimate and hostile origins for both HTTP and WebSocket proxy paths. This follows `server.py`'s `same_origin_mutation()` and `dev_terminal.py`'s strict origin checks.

## Scope notes

- The production selector defaults to legacy pages. A page is enabled only by `MYFOREVER_REACT_PAGES` after its rehearsal and review.
- No production deploy, server restart, tunnel change, data migration, or PR merge is authorized by these implementation defaults.
- The `feat/dev-terminal-professional-ux` branch contains a separate Resume Codex enhancement not present in `origin/main` at this baseline. Preserve/merge it before Dev-page cutover; it is not silently folded into this baseline.
