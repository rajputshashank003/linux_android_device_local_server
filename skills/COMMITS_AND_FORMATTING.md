# Commits and code formatting

Rules every human and AI agent (Codex, Claude, Cursor, Copilot, …) follows in this repository. They are enforced by Git hooks and CI, not only written down.

## Commit authorship

- Every commit is authored as **`rajputshashank003`** with email `120770676+rajputshashank003@users.noreply.github.com`.
- Agents never author commits under their own name, a bot name, or another local account (for example a work account configured globally on the machine). Older commits by other accounts stay as they are; the rule applies to new commits.
- Commit messages carry **no AI-agent attribution**: no `Co-Authored-By:` trailer naming an AI tool or vendor, and no "Generated with …" / "Created by …" lines. Human co-authors are fine.
- Set the identity in this checkout before the first commit (repo-local, so other repos are not affected):

  ```bash
  git config user.name rajputshashank003
  git config user.email 120770676+rajputshashank003@users.noreply.github.com
  ```

- Enforcement: `client/.husky/commit-msg` runs `scripts/check_commit_message.sh`, which rejects a different author name or agent attribution and prints the fix. Tested in `tests/test_commit_rules.py`.
- Never bypass hooks with `--no-verify`. Fix the author or message instead.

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

- After source changes, rebuild with `npm run build` and commit `client/dist`; CI's `scripts/check_dist_fresh.sh` fails on a stale build. The hook does not rebuild for you.
- Python files are not auto-formatted by this hook; follow `CODING_CONVENTIONS.md`.
