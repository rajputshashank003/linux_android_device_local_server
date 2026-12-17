# Universal AI agent instructions

Applies to Codex, Claude, Cursor, Copilot and future agents.

## Skills are the map; the source is the truth

The skills exist so an agent spends its tokens on the task, not on rediscovering the repository. They are an index and a summary of the code, never a replacement for it.

- **Navigate with the skills.** Start from skills/README.md, FILE_INDEX.md, FUNCTIONS_INDEX.md and the relevant module doc to learn where things are, how they connect and which rules apply. Do not scan the repository broadly when a skill already points to the right files.
- **Fast lookup, then verify.** Use the skills, docs and summary.md to find an answer quickly, then confirm that answer in the code before you act on it or report it; the lookup is a lead, not evidence.
- **Verify in the source before you rely on anything.** A skill tells you where to look; it does not prove how the code behaves now. Before acting on a fact (a function, route, flag, limit, path, schema or behaviour), open the code it points to and confirm it. Never assume something is true only because a skill or doc says so. If you could not verify a fact, say so.
- **When the source and a skill disagree, the source wins.** Fix the skill in the same change.
- **Leave the map better than you found it.** If you had to explore source because a skill was missing, wrong or too vague, add or correct that skill in the same change, so the next agent can go straight to the right file.
- **Every change keeps the skills current.** Code changes update the affected skills (update map: CHANGE_MANAGEMENT.md) and summary.md in the same pull request. A new module, script, Termux hook or React screen/component folder gets an entry in FILE_INDEX.md, plus a doc in skills/modules/ when it is a subsystem.
- **Enforced in CI.** The PR rules workflow (scripts/check_pr_rules.py) fails a PR that changes application code without changing skills/, docs/ or summary.md, or that adds an unindexed module. Use the PR label `no-docs-needed` only when nothing an agent relies on changed (for example a pure refactor with identical behaviour). Run it locally before pushing: `python3 scripts/check_pr_rules.py --base origin/main`.

## Rules

1. Before starting, read skills/README.md.
2. Identify and read only task-relevant project docs; use them to find the right files instead of scanning the repository.
3. Verify every detail you rely on against source and tests; skills and docs are an index, not proof.
4. Understand architecture before introducing changes.
5. Search for existing behavior before creating replacements.
6. Avoid duplicate APIs, services, state and supervisors.
7. Follow skills/CODING_CONVENTIONS.md and preserve existing behavior.
8. Keep changes focused; preserve unrelated changes and live deployment state.
9. Treat docs as a map, not truth. If source conflicts, investigate and correct docs.
10. After code changes, identify and update affected docs immediately.
11. Update summary.md when project knowledge changes materially.
12. Keep docs concise, searchable and linked.
13. Record useful architecture decisions and limitations.
14. Never document secrets, credentials, private data or token values.
15. Verify docs against source and run python scripts/validate_knowledge.py.
16. Run relevant tests/compilation; report only executed checks and label historical results.
17. Preserve auth, files, database, tunnel and supervisor unless task explicitly requires reviewed changes.
18. Do not claim PRoot is Docker isolation or Android recovery is guaranteed.
19. Commit under the human contributor's identity (the hook enforces `myforever.requiredAuthor` where it is set), never under an agent or bot name, and never add AI attribution (`Co-Authored-By`, "Generated with") to commit messages. Never commit `client/dist`. See [COMMITS_AND_FORMATTING.md](../COMMITS_AND_FORMATTING.md).
20. Let Prettier format client code (pre-commit does it automatically); never write components on a single line or bypass hooks with `--no-verify`.
21. Name branches `<type>-<short-name>` with a dash (`feat-`, `fix-`, `chore-`, `docs-`, `refactor-`, `test-`, `perf-`, `ci-`, `build-`, `revert-`), for example `feat-smart-clipboard`. Never use a slash (`feat/name`); CI rejects it. See [COMMITS_AND_FORMATTING.md](../COMMITS_AND_FORMATTING.md).
22. If you explored source because a skill was missing or wrong, update that skill in the same change.

For operations, determine the actual source of truth: checkout, live app root, supervisor and DB path. A repo edit does not necessarily update a separate live server.
