# Cron jobs module

Scheduled HTTP requests, health checks and JavaScript, with a persistent run queue, catch-up after downtime and a history that is never deleted. User guide, safety notes and the research behind the choices: [docs/cron-jobs.md](../../docs/cron-jobs.md). Verify every detail below in source before relying on it.

## Files

| File | Role |
|---|---|
| cron_schedule.py | Cron parser (5 fields, names, steps, `@daily`-style macros; classic day-of-month OR day-of-week), `next_times` (per-zone, daylight-saving aware: a skipped time does not run, a repeated time runs once), `missed_times`/`missed_count` (count and latest N run times in a window, capped), `describe` (plain words), timezone list and `server_timezone()` (TZ, /etc/localtime, Android `persist.sys.timezone`). |
| cron_runners.py | One attempt: `run_http` (status spec, keyword, slow limit, redirects re-checked), `run_script` (Node child process), `send_alert` (JSON or plain text webhook). `check_url` and `_guarded_connection` enforce the address policy on the connected peer. `node_info()` finds Node and its permission flags (cached 5 min). `stop_scripts()` ends running scripts when the server stops. |
| cron_sandbox.js | Runs inside `node --permission [--allow-net] -e`: reads the job on stdin, runs the code as `async function job(ctx)` in a `vm` context (no `require`, `process` or `module`; string code generation off), streams `{"t":"log"}` lines and one `{"t":"result"}` line. |
| cron_jobs.py | Validation (`normalize`), the job store and history, the scheduler thread, the run queue and workers, alerts and the `/api/cron` routes (`api()`). |
| app_db.py `_migrate_cron_v6` | Tables `cron_jobs` and `cron_runs` (schema v6, additive, one `BEGIN IMMEDIATE`). |
| server.py | `cron_request` dispatch for GET/POST/PUT/DELETE under `/api/cron`, `/api/cron/test` in `ASYNC_ROUTES`, `CRON_MAX_JSON`, capability `cronJobs`, `cron_jobs.start()` in `main()` and `cron_jobs.stop()` on shutdown. |
| client/src/utils/api_request/cron.ts | Typed client (`cronApi`); `test` uses `apiJob`. |
| client/src/screens/CronJobs/ | The Cron section of the Workspace (see below). |

## Scheduler, queue and workers (cron_jobs.py)

- **One scheduler per machine.** `_loop` first takes an exclusive `flock` on `cron-scheduler.lock` in `handover.state_dir()`; until then `status` is `waiting`. During a zero-downtime restart the old server keeps the lock until `stop()` has let its runs finish (up to `STOP_WAIT_SECONDS`), so only one process ever runs workers.
- **`_tick`** finds due jobs, moves `next_run_at` forward with a compare-and-set (a job is claimed once), and calls `_dispatch`. A run found more than `GRACE_SECONDS` (120) late was missed: `_record_missed` writes one `missed`/`skipped` history row with the count, then queues catch-up runs by the job's `catch_up` (`once`: one run at the latest missed time; `all`: the latest `CATCH_UP_LIMIT` (24), oldest first, as a backlog; `skip`: none). `state.catch_up` feeds the "Back after downtime" notice. The loop sleeps until the soonest `next_run_at` (at most `IDLE_WAIT_SECONDS`) or until woken.
- **The queue is the `cron_runs` rows with status `queued`** (`queued_at` set, `started_at` NULL), so it survives restarts. `_dispatch` inserts one under `BEGIN IMMEDIATE`: one pending run per job (a manual run gets `Conflict`, a scheduled run is recorded as skipped, a catch-up is dropped) unless it is a backlog; at `MAX_QUEUE` (200) waiting runs, a manual run gets `Conflict` and others are skipped with a reason.
- **`_claim`** picks the next run for a worker: manual runs first, then by id; never a second run of a job already running here; catch-up runs only after `catch_up_after` (start + `STARTUP_DELAY_SECONDS`, 20 s); runs of deleted or paused jobs are closed (manual runs of paused jobs still run). Limits: `WORKERS` at a time (`MYFOREVER_CRON_WORKERS`, 1–4, default 2), `START_GAP_SECONDS` between starts, one run at a time below `LOW_MEMORY_BYTES` (256 MiB free), `MAX_SCRIPTS` (1) Node script at a time, and a script waits for its memory limit plus `SCRIPT_HEADROOM_BYTES` (48 MiB) free for up to `MEMORY_WAIT_SECONDS`, then is skipped. The claim itself is one `UPDATE ... WHERE status='queued'`.
- **`_execute`** runs `run_attempts` (retries with delay), `_finish` stores the result, `_after_run` updates failure counters, health state (up/down and when it changed), alerts (one per failing streak, one on recovery, sent on a thread), auto-pause and `last_result` (`ctx.previous` for the next script run). Skipped runs change none of them.
- **Recovery** (`_recover`, after taking the lock): a run still `running` from a server that died is marked `interrupted` and, unless the job skips missed runs, queued again once (`_interrupt`); queued runs are kept, except scheduled runs queued more than `STALE_QUEUE_SECONDS` (1 h) ago, which are closed.
- **`stop()`** wakes everything, waits for running runs, ends scripts still going (`stop_scripts`), marks those runs interrupted, leaves queued runs for the next server, joins the threads and releases the lock.
- Test runs (`test_run`) are not queued and store nothing: one at a time (`_State.tests`), with the same memory check for scripts.

## Data rules

- Runs are never deleted and jobs are never hard-deleted (`deleted_at`; restore clears it and brings the job back paused, within `MAX_JOBS` (50)). `history_size()` reports the row count and approximate bytes (cached briefly).
- Secret-looking header names are masked (`MASK`) in every read; a masked value sent back keeps the stored one (`_headers`). The alert webhook URL is stored in `settings` under `cron.alerts` and only its host is returned (`alerts_public`).
- Run statuses: `queued`, `running`, `success`, `failed`, `timeout`, `skipped`, `interrupted`. Triggers: `schedule`, `manual`, `catch-up`, `missed`, `test`.

## API

All under Basic auth; mutations also pass the same-origin check. Full list in [API_DOCUMENTATION.md](../API_DOCUMENTATION.md). Errors: 400 validation (`ValueError`), 404 `NotFound`, 409 `Conflict`.

## Client (client/src/screens/CronJobs/)

- `CronJobs.tsx`: header (job count, runs kept and size), notices (scheduler waiting/off/stopped, "Back after downtime", Node missing), `components/QueuePanel.tsx`, templates when empty, All/Failing/Paused/Deleted filters, `components/JobCard.tsx` list, `components/JobDetail.tsx` (stats, settings, next runs with the viewer's time only when the clock differs, history with filters and "Show older runs", `components/RunDetail.tsx` modal), `components/JobEditor.tsx` (type, `components/ScheduleField.tsx` builder or cron field with live preview, request/check/code fields, masked headers, reliability and missed-run options, Test run) and `components/AlertSettings.tsx`.
- `useCronJobs.ts`: overview polling (2 s while the queue is busy, otherwise 10 s; `usePolling`, paused when hidden) and actions. `helpers.ts`: labels, tones, the schedule builder (`build_expression`/`parse_expression` round-trip), drafts, `canonical_zone` (new jobs use the server's zone name when the browser reports an alias with the same clock) and `viewer_time`.
- `CronJobs.css`: `cron-` classes, design tokens only, `@media` 860/640/380 px rules mirrored as `@container tool-panel` rules so the screen also fits the side panel.
- Home: `/api/cron/summary` feeds the Device brief insight (failing or auto-paused jobs) in `screens/Home/helpers.ts`.

## Tests

`tests/test_cron_jobs.py` (schedules, describe, missed runs, validation, masking, SSRF policy, runners with a local HTTP server, sandbox limits when Node is present, store and history, the scheduler with catch-up modes, start-up delay, worker and memory limits, full queue, cancel, recovery and stop, alerts and the HTTP routes). Client: `screens/CronJobs/helpers.test.ts` and `CronJobs.test.tsx`; Home insight in `screens/Home/helpers.test.ts`.
