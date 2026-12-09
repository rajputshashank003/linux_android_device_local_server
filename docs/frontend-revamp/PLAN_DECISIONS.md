# Frontend migration decisions

These are the conservative defaults selected to make progress after the user asked the agent to make the needed choices. The legacy UI remains the behavioral oracle; none of these decisions authorizes changing the live server.

| ID | Decision | Rationale / constraint |
|---|---|---|
| D1 | (Revised) Do not commit `client/dist/`; build locally with `scripts/build_client.sh` (run in the background after the server starts by the start scripts when Node is present). Releases attach a prebuilt bundle. | Keeps generated code out of review and history. Devices without Node can download a release bundle; with no build the server falls back to the classic pages. |
| D2 | Use `client/`. | Matches the requested CostOp architecture and keeps frontend tooling separate from Python modules. |
| D3 | Preserve MyForever's existing design tokens, themes, and visual identity. | Architecture is being migrated; product styling is not being redesigned. |
| D4 | Use separate Vite entries: public `index.html` and authenticated `admin.html`. | `/` must remain public while all admin pages and APIs retain Basic Auth. |
| D5 | Keep legacy behavior by default. Approve only `/admin?path=` for React file navigation so folder reload works; track L1 and L3-L9 as deferred divergences. | Avoid silently fixing unrelated legacy quirks. The route behavior will be parity-tested and listed as an intentional divergence. |
| D6 | Replace source-coupled assertions only in the same PR as their behavior-level replacement. | Preserve assertion intent and keep legacy tests active until each page's cutover rehearsal. |
| D7 | Add CI for Python, knowledge validation, frontend typecheck/lint/test/build, build freshness, and parity checks as each becomes available. | Reproducible checks are necessary. Device-only checks must not appear automated. |
| D8 | Keep the existing vendored xterm and PDF.js assets. | Avoid unnecessary asset churn and preserve current licensing/version management. |
| D9 | Use a small `fetch` wrapper (`client/src/utils/api_request/utils.ts`) instead of CostOp's axios layer. | Same central-module pattern as CostOp, no new runtime dependency, and a direct port of legacy `api()` error semantics; timeouts are opt-in because uploads and local AI can run long. |
| D10 | Land the React scaffold and opt-in route switch before the executable parity harness. | Nothing is enabled by default, so the harness still gates every page cutover; this slice only lets reviewers see the shell. |

## Security correction to the supplied plan

No Vite API proxy exists in this slice. When one is added, it must **preserve** incoming browser `Origin` and `Host`. Rewriting `Origin` to the backend target would make cross-site requests appear same-origin to MyForever's mutation defense. Keep the dev server loopback-only and test legitimate and hostile origins for both HTTP and WebSocket proxy paths. This follows `server.py`'s `same_origin_mutation()` and `dev_terminal.py`'s strict origin checks.

## Scope notes

- Superseded (D11, owner decision): React is the default for every page; legacy pages stay as a switchable classic interface (`MYFOREVER_FRONTEND`, `/ui?mode=`), and `MYFOREVER_REACT_PAGES` remains an explicit allowlist.
- No production deploy, server restart, tunnel change, data migration, or PR merge is authorized by these implementation defaults.
- The `feat/dev-terminal-professional-ux` branch contains a separate Resume Codex enhancement not present in `origin/main` at this baseline. Preserve/merge it before Dev-page cutover; it is not silently folded into this baseline.
