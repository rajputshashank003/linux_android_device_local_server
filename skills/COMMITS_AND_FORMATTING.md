# Commits and code formatting

Rules every human and AI agent (Codex, Claude, Cursor, Copilot, …) follows in this repository. They are enforced by Git hooks and CI, not only written down.

## Commit authorship

- Contributors commit under their own Git identity. Agents never author commits under their own name or a bot name; they use the identity of the human they work for.
- In the maintainer's checkout the author is pinned with repo-local config, and the hook rejects any other author there:
- Commit messages carry **no AI-agent attribution**: no `Co-Authored-By:` trailer naming an AI tool or vendor, and no "Generated with …" / "Created by …" lines. Human co-authors are fine.

  ```bash
  git config myforever.requiredAuthor <name>
  git config myforever.requiredEmail <email>   # optional
  ```

  Without that config (any fork or contributor checkout) the author is not checked.
- Enforcement: `client/.husky/commit-msg` runs `scripts/check_commit_message.sh`, which always rejects AI-agent attribution, rejects a different author only when `myforever.requiredAuthor`/`requiredEmail` is set, and prints the fix. Tested in `tests/test_commit_rules.py`.
- Never bypass hooks with `--no-verify`. Fix the author or message instead.

## Branch names

- Format: `<type>-<short-name>`, lowercase, with digits, `.`, `_` or `-` allowed in the name: `feat-smart-clipboard`, `fix-terminal-stability`, `chore-agent-rules`.
- Types: only `feat`, `fix`, `chore` and `refactor`. Docs, tests and CI changes use `chore-`; performance work uses `feat-` or `fix-`. A slash (`feat/name`, `fix/name`) is not accepted.
- Bot branches (`dependabot/…`, `renovate/…`) are exempt.
- Enforcement: the PR rules workflow (`.github/workflows/pr-rules.yml` → `scripts/check_pr_rules.py`). Rename a branch with `git branch -m <new-name>`.

## Formatting (React client)

- Formatting is owned by **Prettier** (`client/.prettierrc.cjs`): tabs, single quotes, JSX single quotes, semicolons, trailing commas, 140-column width. Do not hand-format or write whole components on one line; write normally and let Prettier format.
- `eslint-config-prettier` is loaded last in `client/eslint.config.js` so ESLint checks correctness and Prettier owns spacing.
- **Pre-commit** (`client/.husky/pre-commit` → lint-staged in `client/package.json`) runs on staged client files only:
  - `*.{ts,tsx,js,jsx,mjs,cjs}`: `prettier --write`, `eslint --fix --max-warnings=0 --no-warn-ignored`, `vitest related --run`.
  - `*.{css,json,html,md,yml,yaml}`: `prettier --write`.
  - Fixed files are re-staged automatically. Commits that touch nothing under `client/` skip this step.
- **CI** runs `npm run format:check` before lint, so unformatted code fails the build.
- Commands (in `client/`): `npm run format` formats everything, `npm run format:check` verifies.

## Setup

Hooks are installed by `npm ci` (or `npm install`) in `client/` through the `prepare` script, which sets `core.hooksPath` to `client/.husky`. Without `client/node_modules`, a commit that touches `client/` stops and asks you to run `npm ci`.

## Notes

- `client/dist` is build output and is ignored by Git. Never commit it. Build locally with `bash scripts/build_client.sh` (or `npm run build` in `client/`); `run_myforever.sh` does this automatically in the background when Node.js is installed. CI builds it before the Python tests, and the release workflow attaches a prebuilt bundle to each `v*` tag.
- Python files are not auto-formatted by this hook; follow `CODING_CONVENTIONS.md`.
