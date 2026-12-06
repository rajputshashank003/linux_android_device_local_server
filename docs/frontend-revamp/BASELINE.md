# Frontend migration baseline

## Source revision and working-tree safety

- Baseline source: `db902bfa9e2b611a0f97b2b3a631860512fa81e8` (`origin/main`, `feat: polish mobile Dev terminal scrolling`).
- Tested in a clean detached worktree. No product files were changed.
- The older `/home/.github-push-review` checkout remains behind `origin/main` with unrelated terminal changes and was not modified.
- A separate remote feature branch contains a newer Resume Codex control; that branch is outside this baseline and must not be lost during Dev cutover.

## Baseline checks actually run

| Command | Result |
|---|---|
| `python -m unittest discover -s tests -q` | PASS — 130 tests, 0 failures, 0 skips, 50.928 s. Existing `ResourceWarning` messages report unclosed SQLite connections in tests; they did not fail the suite. |
| `python scripts/validate_knowledge.py` | PASS — 20 required documents; local Markdown links resolve. |
| `python -m py_compile server.py app_db.py hosting.py dev_terminal.py local_ai.py lan_host.py scripts/validate_knowledge.py` | PASS. |
| `bash -n myforever_service.sh myforever_android_watchdog.sh termux/boot/10-myforever.sh` | PASS. |
| `python -m execution_engine.diagnostics` | Basic process/filesystem/lifecycle/loopback and one Nginx OCI smoke test PASS; user namespace creation FAIL (`unshare: unshare failed: Invalid argument`). This does not establish general Docker compatibility. |

The first syntax attempt used a nonexistent `manager/boot` path and returned 127; it was corrected to the repository's actual `termux/boot/` path and passed.

## Test environment limitations

- Node `v26.3.1`, npm `11.17.0`, and Python `3.13.13` are installed.
- No browser executable or Python Playwright package was found in the baseline environment. Browser tests require the Node test package plus a browser on a development host; device behavior still requires Android Chrome manual verification.
- No baseline React artifacts exist.
- The OCI smoke test binds loopback only; public access was not tested here.

## Observable legacy contract

See [FEATURE_INVENTORY.md](FEATURE_INVENTORY.md), [ARCHITECTURE.md](ARCHITECTURE.md), and the generated migration inventory. Preserve Basic Auth challenges, API contracts, localStorage/sessionStorage values, file bytes, upload progress, conversation ownership, timers, focus and keyboard behavior, WebSocket frames, and error text unless an approved divergence explicitly records a change.
