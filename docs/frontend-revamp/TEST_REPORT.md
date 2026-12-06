# Frontend migration test report

## Baseline

See [BASELINE.md](BASELINE.md) for the fresh Python/knowledge/runtime checks against the clean `origin/main` baseline.

## Current migration slice

- The frontend-serving tests cover explicit opt-in selection, Basic-auth protection of admin routes, public landing selection, manifest allowlisting, public-vs-admin asset membership, traversal rejection, and fail-closed missing-manifest behavior.
- React tests cover the preview landing headline, admin entry link, absence of hosting copy, and theme toggle.
- Typecheck, lint, Vitest and Vite production build are run in CI and must pass before merge.
- Real-browser parity, mobile/tablet layout, and Android device checks have not been performed in this slice. Three Playwright preview smoke tests are included for CI; they check only landing/admin shell navigation, not legacy-feature parity or Basic Auth (which is covered through the Python server tests).

## Dependency audit

`npm audit --audit-level=high`: PASS, 0 vulnerabilities in the final locked npm dependency graph. The first draft lockfile contained advisories; versions were upgraded and the clean install/audit repeated.


## Fresh verification on the Android/Termux development device (2026-12-06)

- `python -m unittest discover -s tests -q`: PASS, 137 tests; the suite emitted existing SQLite `ResourceWarning` messages.
- `python scripts/validate_knowledge.py`: PASS (22 required documents; local links resolve).
- `python scripts/audit_test_strength.py`: PASS.
- `python -m execution_engine.diagnostics`: basic runtime, process lifecycle, temporary storage, loopback HTTP, port-conflict and OCI nginx smoke checks passed. User-namespace creation failed with `Invalid argument`, consistent with the Android/PRoot limitation; diagnostics overall reports basic runtime and one OCI smoke test passed.
- Client typecheck, ESLint, Vitest (2 tests), Vite production build, and `npm audit --audit-level=high`: PASS; npm reported zero vulnerabilities.
- `npm run e2e`: NOT RUNNABLE on this Termux runtime. Playwright exits with `Unsupported platform: android` before launching a browser. The same three smoke tests are configured for the Linux GitHub Actions runner; device visual checks remain for the owner to perform.
- Local Vite HTTP checks: `/`, `/admin`, and `/admin/login` returned HTTP 200. This confirms the preview routes serve pages, not browser rendering or backend integration.

## CI follow-up

The first GitHub Actions run exposed pre-existing environment assumptions in the Python tests (Android ARM64, a local `llama-server` executable, and the local inference key file). The test fixtures now use temporary fake executables/keys and an explicit ARM64 mock. No production backend behavior is changed by this test-only portability correction. The initial GitHub Actions client job passed, including all three Playwright smoke checks and the dist-freshness check. The corrected full Python suite passes locally; a fresh GitHub Actions run is pending after push.

The first corrected GitHub retry passed in one Python runner but hit a transient 3-second timeout on `/api/hosting/status` in the parallel duplicate run; the response/assertions were unchanged and that test now uses a 10-second ceiling. CI was also narrowed to run feature-branch builds through the PR event (with push builds retained on `main`), avoiding duplicate full-suite runs. A new run is pending.

After the timeout and trigger updates, `python -m unittest discover -s tests -q` passed locally again (137 tests).
