# Contributing to MyForever

Thanks for helping. MyForever (shown in the UI as **MyFile**) is a self-hosted file workspace that runs on Android through Termux and on ordinary Linux or macOS. Bug reports, fixes, docs and UI polish are all welcome.

## Before you start

- Search [existing issues](https://github.com/rajputshashank003/linux_android_device_local_server/issues) first. For larger changes, open an issue to agree on the approach before writing code.
- Security problems: do **not** open a public issue. Follow [SECURITY.md](SECURITY.md).
- By contributing you agree that your work is released under the [MIT License](LICENSE).

## Project map

| Path | What it is |
| --- | --- |
| `server.py` | Python standard-library HTTP server: routes, HTTP Basic auth, file operations |
| `app_db.py` | Private SQLite store (conversations, clipboard history, hosting registry, indexes) |
| `agent.py`, `local_ai.py`, `rag.py` | Optional file agent, loopback-only local model, document retrieval |
| `hosting*.py`, `direct_host.py`, `execution_engine/` | Optional app hosting on the device |
| `dev_terminal.py` | Browser terminal (PTY over WebSocket) |
| `client/` | React 18 + TypeScript + Vite interface (the default UI) |
| `ui.html`, `hosting.html`, `dev.html`, `landing.html` | The classic interface, kept and switchable (`/ui?mode=legacy`) |
| `skills/` | The project knowledge base. Start at [skills/README.md](skills/README.md) |
| `tests/` | Python `unittest` suite |

## Development setup

Requirements: Python 3.10+ and, for the React client, Node.js 20+.

```bash
git clone https://github.com/rajputshashank003/linux_android_device_local_server.git
cd linux_android_device_local_server
bash run_myforever.sh            # builds the client if Node is installed, then serves http://127.0.0.1:8000
```

Working on the client with hot reload:

```bash
cd client
npm ci                           # installs dependencies and the Git hooks
npm run dev                      # http://127.0.0.1:5173, proxies /api and /ws to the server on :8000
```

Set `MYFOREVER_API_TARGET` to point the dev server at a backend on another port.

## Checks

Run what your change touches before opening a pull request. CI runs all of it.

```bash
python3 -m unittest discover -s tests -q
python3 scripts/validate_knowledge.py
python3 scripts/audit_test_strength.py
```

```bash
cd client
npm run typecheck && npm run lint && npm run format:check && npm test && npm run build
npm run e2e                      # Playwright; needs `npx playwright install chromium` once
```

## Guidelines

- **Tests ship with the change.** Bug fixes need a regression test that fails without the fix. Python tests live in `tests/`; client tests sit next to the source (`Foo.tsx` → `Foo.test.tsx`).
- **Keep the core dependency-free.** The server uses only the Python standard library; optional features stay isolated. Do not add npm dependencies for small UI changes.
- **Security first.** Every new route uses the existing authentication and same-origin checks, validates input server-side, never accepts arbitrary filesystem paths, and never logs passwords, tokens, prompts or file contents. Read [skills/SECURITY.md](skills/SECURITY.md).
- **Never touch `shared/`**: it is the user's data. Databases, model weights, keys and logs stay out of Git.
- **Keep the classic interface working.** Do not delete the legacy pages; route and API changes must stay compatible with them.
- **Client code** uses the design tokens in `client/src/styles/tokens.css` (light and dark), the shared components in `client/src/components/`, and HTTP only through `client/src/utils/api_request/`. Prettier and ESLint run on commit.
- **Docs are part of the change.** Update the relevant file in `skills/` and `summary.md` when behaviour, routes, configuration or workflows change, and add new modules or screens to `skills/FILE_INDEX.md`. CI checks this (`python3 scripts/check_pr_rules.py --base origin/main`); the PR label `no-docs-needed` is for changes that alter nothing documented.
- `client/dist` is build output and is not committed. Build it with `bash scripts/build_client.sh` (or `npm run build` in `client/`).

## Commits and pull requests

- Name branches `<type>-<short-name>` with a dash, never a slash: `feat-smart-clipboard`, `fix-terminal-reconnect`, `chore-update-deps` (types: `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `perf`, `ci`, `build`, `revert`). CI rejects other names, including `feat/…`.

- Write clear commit messages in the imperative mood (`fix: keep clipboard edits during polling`). Conventional prefixes (`feat`, `fix`, `docs`, `test`, `chore`, `build`) are preferred.
- The `commit-msg` hook rejects AI-tool attribution trailers (`Co-Authored-By: <AI tool>`, "Generated with …"). Human co-authors are fine.
- Never bypass hooks with `--no-verify`.
- Keep pull requests focused. Describe what changed, why, and how you tested it (the PR template has the checklist). Screenshots help for UI changes; include light and dark, desktop and phone widths.

## Using AI coding agents

Agents (Claude Code, Codex, Cursor, Copilot and others) follow [AGENTS.md](AGENTS.md), which points to the same rules in `skills/`.
