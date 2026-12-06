# Frontend evaluation plan

Correctness is defined by the legacy pages and backend outcomes, not visual similarity or a successful build.

## Verification loop

For every screen or mismatch: inspect source → specify legacy behavior → write a failing behavior test → implement → run focused checks → compare the same deterministic scenario against legacy → independently review → update ledgers and knowledge docs. Never weaken an existing Python assertion.

## Layers

| Layer | Evidence |
|---|---|
| Python | Existing unittest suite, page/asset switch tests, fixture contract tests. |
| Helpers | Vitest for pure formatting, URL, storage, input, scrolling, markdown, and response normalization. |
| Screens | Testing Library + deterministic request mocks for loading, empty, error, 401, focus, timer lifecycle, and stale responses. |
| Browser | Playwright journeys against isolated local fixture servers, comparing requests, semantic DOM, URL/title, storage changes and WebSocket frame metadata. |
| Device | Manual Android Chrome checks for touch, virtual keyboard/viewport, PDF/xterm and real PTY. Report only checks actually run. |

## Determinism and privacy

Fixtures use a temporary Shared tree and SQLite file. Never point parity runs at production DB, real `shared/`, a real AI provider, public hosting, the live tunnel, or real conversations. Mock AI at its module boundary. Normalize nondeterministic IDs/timestamps, but do not strip meaningful values. Do not record credentials, file bytes, prompts, command output, terminal transcripts, or environment secrets. WebSocket parity records frame type/payload shape only.

Run legacy-vs-legacy and React-vs-React determinism checks before trusting cross-version diffs. A fingerprint groups a stable scenario/checkpoint/channel and first JSON-path difference. Investigate the first divergence; do not silence an unapproved mismatch. A closed fingerprint must remain absent for three complete runs.

## Current baseline and gaps

Baseline results are in [BASELINE.md](BASELINE.md). The parity harness is not yet implemented. React source, browser scenarios, contract fixtures and coverage thresholds are not yet implemented. These are explicit phase exit gates, not implied by the Python baseline passing.
