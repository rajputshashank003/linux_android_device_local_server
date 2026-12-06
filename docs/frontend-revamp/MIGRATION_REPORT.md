# Migration report

## Status

The full vanilla-to-React migration is in progress on `feat/react-full-revamp`. PR #7 provided the React/Vite foundation; this branch adds substantial but not yet parity-verified screen implementations. It is not complete and should not be treated as production cutover.

## Implemented in the active worktree

- React 18 / TypeScript / Vite multi-entry public and admin client.
- Centralized same-origin API helpers using Fetch, with XHR restricted to the upload progress boundary. No Axios.
- Admin shell, route composition, theme/capabilities contexts, and a public Landing component.
- Workspace file browsing/management, clipboard, chat, Agent, health/log/database/direct-hosting panels; database and Agentic Chat screen wrappers; hosting route wrappers; Dev PTY/xterm view.
- Optional serving selector for landing/admin/host/dev. Legacy files and source-coupled tests remain.
- Fixture-based Playwright specs and test server harness are present but Playwright is not executable in the current Android Node environment.

## Not complete

- Legacy behavior parity has not been run; no deterministic old-vs-new checkpoint harness is present.
- The generated parity matrix still includes unmapped endpoints.
- Several workspace areas are combined or generic rather than complete independent four-file screens; full local AI/RAG/activity/model-management and view interactions need more migration work.
- The route selector is empty by default; React is not the default for any production route.
- Legacy HTML is not deleted. Source-coupled tests have not been replaced with behavior tests.
- Comprehensive Vitest/RTL screen coverage and Playwright desktop/mobile checks are absent.
- Manual browser and physical Android checks were not performed.

## Test evidence

See [`TEST_REPORT.md`](TEST_REPORT.md). Current verified checks do not establish feature parity or production readiness.
