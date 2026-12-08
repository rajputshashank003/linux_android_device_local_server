# Coding conventions

- Follow the existing Python/vanilla JS approach; avoid new frameworks for small features.
- Use focused functions and explicit validation/error mapping. Pass subprocess argv arrays; never interpolate browser data into shell strings.
- New HTTP APIs belong in FileHandler dispatch and a service module. Preserve auth order and same-origin mutation checks.
- Resolve paths below their explicit root and reject symlinks/traversal.
- Parameterize SQL values. Validate and quote dynamic identifiers.
- Protect shared state with locks; bound work, queues and buffers. Preserve process identity/per-app serialization.
- Allowlist and redact log data. Never log prompts, file bodies, credentials, auth headers or private keys.
- Reuse UI tokens; preserve accessibility, theme, mobile and reduced motion.
- Only mark ready/running after runtime readiness. Preserve null/unavailable metrics.
- Tests use unittest, temporary paths, controlled child processes and mocked remote APIs.
- React client: Prettier owns formatting (pre-commit + CI `format:check`); see COMMITS_AND_FORMATTING.md.
- Commits: the contributor's own identity (pinned in the maintainer's checkout), no AI attribution; see [COMMITS_AND_FORMATTING.md](COMMITS_AND_FORMATTING.md).
- Update affected skills and summary.md after code changes.
