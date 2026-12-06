# Migration report

## Completed in this slice

- Added a pinned React 18 / TypeScript / Vite workspace with separate public and admin HTML entries.
- Added a small public landing preview matching MyForever's green/light-dark theme family and a non-functional admin review shell.
- Added the opt-in `MYFOREVER_REACT_PAGES` serving switch and manifest-constrained static asset serving. Empty/unset switch keeps the existing UI unchanged.
- Added unit and HTTP tests, knowledge updates and a CI workflow.

## Still required

The baseline harness, screen-by-screen migrations, API contract fixtures, parity scenario suite, complete old-vs-new evaluation, device tests, and feature cutovers are not complete. The React admin shell is not an operational replacement.
