# Source-coupled test migration ledger

Do not delete or weaken a legacy assertion before its behavior-level replacement is merged in the same PR as that page's cutover.

| Legacy assertion group | Protected behavior | Replacement required | Status |
|---|---|---|---|
| `tests/test_platform.py` landing/admin assertions (183–227) | Public landing content and admin separation/auth | Python serving contract + landing/admin Playwright scenario + RTL route/accessibility test | Legacy active; partial React tests exist, replacement incomplete |
| `tests/test_platform.py` UI source assertions (265–320) | Main workspace/menu/model-picker behavior | RTL and parity scenarios for routes, menu visibility, model picker and tabs | Legacy active; partial React tests exist, replacement incomplete |
| `tests/test_hosting.py` served-HTML/source assertions (449–492) | Dedicated routes, menu integration, actual deployment list/details behavior | Python route/auth tests + RTL/Playwright page behavior against API fixtures | Legacy active; partial React tests exist, replacement incomplete |
| `tests/test_dev_terminal.py` helper extraction and exact sequence assertions (157–183, 237–319, 508–560) | Input sequences, output splitting, scroll math, PTY/session protocol | Vitest same expected values + Python fixture contract + authenticated PTY browser flow; retain skip guards for device-only tests | Legacy active; partial React tests exist, replacement incomplete |
| `tests/test_agent_send_readiness.py` classic-function extraction | Model readiness and send gating | Vitest hook/component behavior plus existing backend/API integration assertions | Legacy active; partial React tests exist, replacement incomplete |
| API-only assertions across `tests/` | Existing auth, response shape, side effects, storage and routes | Keep unchanged; add client contract tests; do not replace backend tests | Active |

Before each migration, re-read exact assertions and record intent; this grouped ledger is not permission to remove an assertion wholesale.
