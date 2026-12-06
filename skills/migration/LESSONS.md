# Migration lessons (append-only)

| ID | Date | Fingerprint / scope | Wrong approach | Why rejected | Correct approach | Enforced by |
|---|---|---|---|---|---|---|
| M-001 | 2026-12-06 | Vite proxy / Origin validation | Rewrite every proxied Origin to `http://127.0.0.1:8000`. | Makes a cross-site request appear same-origin and weakens `same_origin_mutation()`. | Keep Vite loopback-only and preserve browser `Origin` and `Host`; test positive and hostile HTTP + WebSocket proxy flows. | Plan review; tests pending |
| M-002 | 2026-12-06 | Source baseline / feature branch | Treat Resume Codex feature branch as `origin/main`. | It is unmerged; baseline `origin/main` is `db902bf`. | Build migration branch from fetched `origin/main`; preserve the separate feature and include it before Dev cutover. | Git baseline checks |

| M-003 | 2026-12-06 | Client preview dependency install | Let Framer Motion's broad `motion-dom` semver range resolve to the newest minor | Framer Motion 12.6.2's generated code imported exports removed by motion-dom 12.43.0; Vite dev dependency prebundle failed | Pin `motion-dom` and `motion-utils` to the compatible 12.6.1 / 12.5.0 pair via npm overrides and verify with clean `npm ci`, dev server, typecheck and build | dependency override + build checks |

| M-004 | 2026-12-06 | Client dependency security review | Keep old scaffold tool versions just because they match an existing repo | Fresh npm audit found advisories including high/critical issues in the initial Vite/React Router/Vitest toolchain | Upgrade to patched same-compatible releases, perform a clean npm ci, rerun all scripts and audit until npm reports zero vulnerabilities | lockfile + CI checks + security report |

| M-005 | 2026-12-06 | PR #7 CI | Existing backend tests relied on the tablet's ARM64 host, installed llama-server, and private key file | GitHub Linux runners do not have device-local runtime state; a full suite failed although the same suite passed on Termux | Make tests explicitly provide fake executables/keys in temporary directories and mock the intended host architecture; never add real credentials or weaken assertions | `tests/test_local_ai.py`, `tests/test_hosting.py` |

| M-006 | 2026-12-06 | PR #7 CI retry | Keep a three-second timeout on a loopback status endpoint during a full parallel suite | A hosted runner transiently exceeded the short budget while the same suite passed on the tablet and another runner | Give the single runtime-diagnostics HTTP assertion a ten-second ceiling and keep status/content assertions intact; run branch CI only through its PR to avoid duplicate suites | `tests/test_hosting.py`, `.github/workflows/ci.yml` |
