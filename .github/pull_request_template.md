## What and why

<!-- What does this change, and why is it needed? Link the issue: "Fixes #123". -->

## How it was tested

<!-- Commands you ran and what you checked by hand (platform, browser, Termux device). -->

## Checklist

- [ ] Python tests pass: `python3 -m unittest discover -s tests -q`
- [ ] Client checks pass (if `client/` changed): `npm run typecheck && npm run lint && npm run format:check && npm test && npm run build`
- [ ] Logic changes have tests; bug fixes have a regression test
- [ ] Branch is named `<type>-<short-name>` (only `feat-…`, `fix-…`, `chore-…` or `refactor-…`), not `feat/…`
- [ ] Docs, `skills/` and `summary.md` are updated for changed behaviour, new modules are in `skills/FILE_INDEX.md`, and the skills were checked against the code (`python3 scripts/validate_knowledge.py`, `python3 scripts/check_pr_rules.py --base origin/main`)
- [ ] No secrets, personal data, `shared/` contents or `client/dist` are committed
- [ ] No AI attribution in commit messages
