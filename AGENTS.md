# Repository guidance for coding agents

## Project shape

MyForever is a Python HTTP file server. Its default UI is the React + TypeScript client in `client/` (built locally into `client/dist`, which is not committed); the classic pages (`ui.html`, `landing.html`, `hosting.html`, `dev.html`) remain selectable with `MYFOREVER_FRONTEND=legacy` or `/ui?mode=legacy`. It is designed to run on Android through Termux, as well as ordinary Python environments. Core server code uses the Python standard library; optional document and local inference features are isolated in modules such as `agent.py`, `local_ai.py`, `rag.py`, and `health.py`.

## Preserve existing behavior

- Keep the server on its established port and preserve existing routes, authentication, file operations, and deployment scripts.
- Treat `shared/` as user data. Never overwrite, delete, or commit its contents.
- Keep model weights, API keys, tunnel tokens, local settings, databases, logs, and process state out of Git.
- Local inference must remain loopback-only and must not silently fall back to a remote provider.
- Prefer focused, backward-compatible edits and reuse the existing APIs and UI patterns.
- Do not change DNS, Cloudflare Tunnel, router, or hosting configuration as part of ordinary application work.

## Frontend

- React (`client/`) is the default frontend. The legacy pages stay as a switchable classic interface (`MYFOREVER_FRONTEND=legacy` or `/ui?mode=legacy`); never delete them. Read `skills/modules/FRONTEND_REACT.md` and `skills/CONFIGURATION.md` before client work.
- `ui.html` contains legacy frontend markup, styles, and scripts. Preserve mobile layouts and existing themes when porting behavior.
- Use existing CSS tokens and route/tab behavior. Avoid adding dependencies for small UI changes.
- Keep status and loading indicators tied to real backend state; do not fabricate progress or model activity.
- Ensure controls remain keyboard accessible and respect reduced-motion preferences.

## Backend and data

- Use the existing authentication checks for new endpoints.
- Validate identifiers and file access server-side; never accept arbitrary filesystem paths from the browser.
- Do not log prompts, file contents, credentials, authorization headers, or private keys.
- Database work must use the existing local SQLite service and migrations. Keep the database outside `shared/` and do not introduce destructive migrations.

## Verification

- Run `python -m unittest discover -s tests -q` for the full suite when Python behavior or routes change.
- Run `python -m py_compile` on modified Python files.
- For inline JavaScript edits, extract scripts from `ui.html` and run `node --check` when Node is available. For React changes, run client formatting/type/lint/unit/build checks and verify parity before changing the serving default.
- Report browser/device checks only when actually performed. Do not claim public access or model inference was tested unless it was tested against the real service.

## Commits and formatting

- Commit under the human contributor's own Git identity, never an agent or bot name, and never add AI attribution (`Co-Authored-By: <AI tool>`, "Generated with …") to commit messages. The `commit-msg` hook rejects AI attribution; in a checkout where `git config myforever.requiredAuthor` is set (the maintainer's), it also enforces that author.
- Do not commit `client/dist`; it is build output (`bash scripts/build_client.sh`).
- Name branches `<type>-<short-name>`: `feat-`, `fix-`, `chore-` (also `docs-`, `refactor-`, `test-`, `perf-`, `ci-`, `build-`, `revert-`), for example `feat-smart-clipboard`. Never use a slash (`feat/name`). CI checks it.
- Client code is formatted by Prettier through the pre-commit hook (run `npm ci` in `client/` once to install it). Never use `--no-verify`.
- Details: [skills/COMMITS_AND_FORMATTING.md](skills/COMMITS_AND_FORMATTING.md).

## Mandatory project knowledge system

Before performing any task in this repository:

1. Read skills/README.md.
2. Read skills/agents/UNIVERSAL_AGENT_INSTRUCTIONS.md.
3. Read the relevant project documentation and use it to find the files to open, instead of scanning the repository.
4. Verify every detail you rely on against the source code. Skills and docs are an index and a summary, not proof: never assume behaviour only from them, and when they disagree with the source, the source wins and the skill gets fixed.
5. Follow documented development conventions.
6. Update affected skills and summary.md after code changes.

Documentation maintenance is mandatory for every development task. Code changes update the affected skills and summary.md in the same pull request; new modules, scripts and React screens get a skills entry; and if you had to explore source because a skill was missing or wrong, fix that skill too. CI enforces this (`scripts/check_pr_rules.py`, PR label `no-docs-needed` for real exceptions). Full rules: [skills/agents/UNIVERSAL_AGENT_INSTRUCTIONS.md](skills/agents/UNIVERSAL_AGENT_INSTRUCTIONS.md).

The skills directory is the shared knowledge source for all agents. Keep this file focused on repository-wide safety rules rather than duplicating module documentation.

## Knowledge maintenance

Read skills/CHANGE_MANAGEMENT.md for changes affecting architecture, APIs, data, configuration, dependencies, security or workflows. Run python scripts/validate_knowledge.py for documentation updates. It checks files and local links; it does not synchronize source facts automatically.
