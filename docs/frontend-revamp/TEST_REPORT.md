# Frontend revamp test report

## Current branch run (2026-12-06)

This report applies to the in-progress `feat/react-full-revamp` worktree, not to `origin/main` or the live Termux server.

| Check | Result | Evidence / limitation |
|---|---|---|
| `python -m unittest discover -s tests -q` | PASS, 146 tests (current branch run) | Executed after regenerating static inventories; output includes existing PTY and route tests. |
| `npm run format:check` | PASS | Prettier check executed in `client/`. |
| `npm run typecheck` | PASS | Strict TypeScript check executed. |
| `npm run lint` | PASS | ESLint executed. |
| `npm test -- --run` | PASS, 10 files / 25 tests (current branch run) | Vitest + Testing Library; coverage remains a small subset of required feature/screen coverage. |
| `npm run build` | PASS | Vite multi-entry build; admin bundle is separate from public landing entry. |
| `python scripts/audit_test_strength.py` | PASS | Executed from repository root. |
| `python scripts/validate_knowledge.py` | PASS | 23 required documents and local links validated. |
| `python -m execution_engine.diagnostics` | PASS with a known user-namespace failure | Diagnostics reports basic runtime and one OCI image smoke test passed; user namespaces unavailable. Not a frontend or public-route test. |
| `python -m py_compile server.py frontend_serving.py tests/test_frontend_serving.py` | PASS | Executed. |
| `bash -n scripts/preview_frontend.sh termux/boot/10-myforever.sh` | PASS | Executed with actual repository paths. |
| `npm run e2e` | BLOCKED (executed on current Termux source) | Playwright detects `process.platform === "android"` and throws `Unsupported platform: android`; no browser binary is installed. Earlier Linux CI E2E passed 16 tests before the latest Agent changes; a fresh CI run is still required. |
| Manual real-server check at 375 px and desktop in both themes | NOT RUN | Requires a supported browser and real server session. |
| Physical Android Chrome touch/keyboard/PTY checks | NOT RUN | Cannot be inferred from unit tests or build. |
| Old-vs-new behavior parity | NOT VERIFIED | No executable parity harness/checkpoint fingerprint run exists. Static inventory is not parity evidence. |

## Specific regressions fixed and tested

- React Dev terminal now sends its one PTY `attach` frame only after the server's `ready` frame. A Testing Library test asserts that no attach frame is sent on WebSocket open and exactly one is sent after `ready`.
- Agentic Chat refreshes saved conversation messages before sending and checks generation state around asynchronous requests to avoid stale results replacing the selected conversation.
- Workspace file operations include sequential multi-file upload, progress display, folder ZIP download and move action; these additions have not yet received full API-backed browser parity tests.

## Acceptance status

The frontend revamp is **PARTIALLY VERIFIED**. The implementation, test matrix, parity harness, source-coupled test migration, full feature parity, default route cutover and manual/device checks are incomplete. Legacy pages remain in the repository and remain the server default. Do not deploy or mark this migration ready based on these results.


## Follow-up Agent implementation (2026-12-06)

- Added the dedicated React Agent screen and mounted it in the Workspace Agent section.
- Added existing API calls for agent status/files/tags, OpenRouter ask, local chat/model lifecycle/logs, and RAG status/actions. No backend routes were added.
- Added provider/model persistence using the existing localStorage keys, six-file and three-image limits, local text-only guard, actionable model-not-ready toast, download status polling, model delete/unload/log controls, and source-safe markdown rendering.
- Agent-specific Vitest result after this change: **6 tests passed** (submit, selection limit, 401/error rendering, local model readiness guard/actionable load toast). TypeScript and ESLint checks passed after this code was added.
- On the same worktree, Python 146/146 tests, Vitest 27/27 tests, Prettier check, TypeScript, ESLint and Vite build completed successfully. The static inventory was regenerated before the Python run. Playwright was attempted on-device and remains blocked by unsupported Android platform.
- This does not close the Agent migration gate: legacy model-picker accessibility, load-stage diagnostics/recovery behavior, PDF/RAG modal details, complete feature-level tests, and legacy-vs-React parity remain incomplete. Full suite/build/E2E must be rerun after the final change set.
