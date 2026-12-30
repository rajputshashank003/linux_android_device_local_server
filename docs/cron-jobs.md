# Cron jobs

YouNode can run work on a schedule, right on the device: call an API and keep what it answered, watch that a site or route stays up, or run a short JavaScript function. Open **Tools → Cron**, or the Cron insight on Home when a job is failing. Code map for maintainers: [skills/modules/CRON_JOBS.md](../skills/modules/CRON_JOBS.md).

## Job types

| Type | What it does | Kept in the history |
|---|---|---|
| HTTP request | Any method, URL, headers and body (POST/PUT/PATCH/DELETE). Succeeds when the status matches (default `2xx`; `200`, `200-299` or `200,301` also work) and, optionally, the body contains (or does not contain) a keyword. | Status, time, size and the first 4 KB of a readable body. |
| Health check | A GET/HEAD that must answer in time, with an optional "slow" limit. Shows **Up** or **Down**, and how long since that changed. | Status and time; the first 1 KB of the body only when the check fails. |
| JavaScript | An async function run by Node.js. `fetch`, `console`, timers and the web APIs are available; `ctx` holds `job`, `trigger`, `attempt`, `scheduledFor` and `previous` (what the last successful run returned). Return a value to keep it. | Console output (16 KB) and the returned value (16 KB). |

Every job can be tried with **Test run** in the editor before it is saved. Nothing from a test run is stored.

## Schedules

Pick Minutes, Hourly, Daily, Weekly or Monthly, or type a cron expression: five fields (`minute hour day-of-month month day-of-week`), with ranges, lists, steps, month and day names, and `@hourly`, `@daily`, `@weekly`, `@monthly` and `@yearly`. Days follow classic cron: when both day-of-month and day-of-week are set, either one matches. Each job has its own timezone (the editor starts with this device's). A time that daylight saving skips does not run that day; a time that happens twice runs once. The editor shows the schedule in words and the next five run times as you type.

## Reliability options

- **Retries** (0–3) with a delay (5–300 s) before a run counts as failed.
- **Alert after** N failures in a row: one alert per failing streak, and one when the job recovers.
- **Pause after** N failures in a row (off by default). The job shows why it was paused.
- **Missed runs**, for when YouNode was off or the device slept: **Run once** (default), **Run each** (each missed run in turn, the latest 24 at most; not offered for health checks, since an old check tells you nothing) or **Skip**. A run found more than 2 minutes late counts as missed. Missed runs are always written to the history, even when skipped.
- A job never overlaps itself: if a run is still going (or waiting), the next scheduled run is recorded as skipped.

## When YouNode comes back after downtime

On start, the scheduler looks at every job's next run time. A job that should have run while YouNode was off gets one history entry ("Missed 12 runs while YouNode was not running: running it once now.") and catch-up runs as its Missed runs option says. Catch-up runs wait 20 seconds so YouNode can finish starting, then go through the queue like any other run. The Cron page shows a "Back after downtime" notice with how many runs were missed and queued.

A run that was going when YouNode stopped is marked **Interrupted** and, unless the job skips missed runs, queued again. Runs that were waiting in the queue stay there and run on the next start; a scheduled run that waited more than an hour is closed instead, because the missed-run check already covers that time.

## The run queue (sized for a 4 GB tablet)

Every run, scheduled or manual, goes into a queue that is stored in SQLite, so waiting runs survive a restart. Workers take runs from it:

- **2 runs at a time** by default (`MYFOREVER_CRON_WORKERS`, 1–4), with starts spaced half a second apart.
- **1 JavaScript run at a time.** A sandboxed Node script measured about 62 MB of memory; a script also waits until its memory limit plus 48 MB is free (up to 10 minutes, then it is skipped with a reason).
- **1 run at a time when less than 256 MB is free.**
- Manual runs go first; then runs in the order they were queued.
- At most **200 runs waiting**. Past that, scheduled runs are skipped with a reason and Run now says the queue is full.

The queue panel on the Cron page shows what is running and waiting; a waiting run can be removed.

## History is never deleted

Every run stays in the history. There is no pruning and no clear button. Deleting a job hides it and keeps its history; it can be restored, paused, from the **Deleted** filter. Up to 50 jobs can be active at once. The header shows how many runs are kept and how much space they take.

## Alerts

One webhook for all jobs (**Alerts** button): JSON (works with Slack, Discord, Google Chat, Mattermost and Telegram with `chat_id` in the URL) or plain text (ntfy). Alerts are sent for a failing streak and for recovery. **Save and send a test** checks the URL. The saved URL is never sent back to the browser; the page only shows its host.

## Safety

- Only the admin can create jobs (Basic auth and same-origin checks on every route).
- Requests may reach the internet, this device and the home network (watching other devices at home is a main use). Cloud metadata, link-local, multicast and unspecified addresses are refused, checked on the address the connection actually used and again on every redirect.
- Headers whose names look secret (containing auth, cookie, token, secret, key, password, signature or session) come back masked as `••••••`. Leaving the mask in place keeps the saved value.
- JavaScript runs in its own Node.js process with Node's permission model: no file system, child processes, workers, addons or WASI; network only. It also gets a memory cap (16–256 MB, default 64), a timeout (1–120 s), a CPU limit, a lower priority, a clean environment and an empty private folder. Node describes this model as a seat belt against mistakes, not a wall against hostile code. That fits here because only the admin, who already has a shell on this device, can add code.
- Prompts, bodies, headers and alert URLs are never written to the server log; `cron.run` and `cron.alert` events record only the job kind, outcome and timings.

## Settings

| Setting | Effect |
|---|---|
| `MYFOREVER_CRON=0` | Turns scheduling off. Jobs and history stay readable; Run now explains that scheduling is off. |
| `MYFOREVER_CRON_WORKERS` | Runs at a time, 1–4 (default 2). |

Only the server holding `cron-scheduler.lock` (in `MYFOREVER_STATE_DIR`, default `~/.local/state/myforever/`) schedules and runs jobs. During a zero-downtime restart the new server waits until the old one has finished its runs and released the lock, so no run starts twice.

JavaScript jobs need Node.js 20 or newer for its permission model (`pkg install nodejs-lts` in Termux). The server uses `--permission`, or `--experimental-permission` on older versions, and adds `--allow-net` where Node would otherwise block the network. The Cron page says when Node is missing or too old.

## Research behind the choices

| Decision | Based on |
|---|---|
| Job settings: method, headers, body, timeout, notify on failure and recovery, auto-pause after failures | cron-job.org (auto-disables after 15 failures in a row) and EasyCron (alert only after N failures in a row). |
| Health checks: expected status, keyword or "must not contain", retries, response time, up/down changes | Uptime Kuma HTTP monitors. |
| Missed runs: run once by default, run each, or skip | Quartz misfire instructions (fire once now, or do nothing), Hangfire misfire modes (Relaxed, Strict for each missed run, Ignorable), systemd `Persistent=true`, and anacron, which runs missed jobs after a start-up delay. |
| A cap on catch-up runs (24) | Kubernetes CronJobs stop catching up after 100 missed schedules and offer `startingDeadlineSeconds`. |
| Catch-up start-up delay and spaced starts | anacron's start-up delay and systemd's `RandomizedDelaySec`, so a burst after boot does not compete with YouNode starting. |
| Small worker pool, one script at a time | Job-queue guidance (for example BullMQ) to keep concurrency at 1–2 for CPU-heavy work, and a measured 62 MB per sandboxed Node script on a device with about 4 GB of memory. |
| A persistent queue in SQLite, claimed with one atomic update | Survives restarts without a new dependency; the lock-holder rule matches the existing zero-downtime hand-over. |
