# Universal AI agent instructions

Applies to Codex, Claude, Cursor, Copilot and future agents.

1. Before starting, read skills/README.md.
2. Identify and read only task-relevant project docs.
3. Verify important implementation details against source and tests.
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

For operations, determine the actual source of truth: checkout, live app root, supervisor and DB path. A repo edit does not necessarily update a separate live server.
