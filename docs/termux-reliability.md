# MyForever reliability on Android / Termux

## Audited deployment

This machine is a non-root test tablet-class ARM64 tablet running Android 16 and Google Play Termux (the installed environment was observed directly during this audit; earlier project notes mention Android 10, so re-check after any OS change). The core MyForever server runs directly in Termux, supervised by `lan_host.py`; it is not in Docker or PRoot. Hosted applications may use PRoot-Distro independently.

- Live project / working directory: `$HOME` (`/data/data/com.termux/files/home`). The review checkout is `$HOME/myforever-checkout`.
- Main server: `server.py`, port 8000, launched by the supervisor with the existing private password file.
- Supervisor: `lan_host.py --manage-server`, started detached by `bash ~/myforever_service.sh start`; a `flock` lock and verified PID prevent duplicate managed supervisors.
- LAN discovery/access: existing Wi-Fi address proxy and mDNS child managed by the same supervisor.
- Cloudflare Tunnel: same supervisor, existing `cloudflared tunnel run --token-file ...`, loopback metrics at `127.0.0.1:20241`. Tunnel token/configuration and DNS were not modified.
- Database: embedded SQLite at `~/.local/share/myforever/platform.sqlite3`; there is no separate database service/process.
- Files: `$HOME/shared`; model files and settings remain in their existing private Termux locations.
- State: `~/.local/state/myforever/reliability.json`; bounded operational history only, mode 0600, atomic replace. Supervisor log is `~/.local/state/myforever/supervisor.log`; tunnel log is `$HOME/cloudflared.log`. Live append-only logs are compacted when they exceed 2 MiB, retaining roughly the newest 1 MiB.
- Boot script: repository copy `termux/boot/10-myforever.sh`; the installed hook is `$HOME/.termux/boot/10-myforever.sh`, executable. It sets an explicit Termux environment, waits 20 seconds, then invokes the idempotent service manager with `MYFOREVER_SKIP_CLIENT_BUILD=1` so frontend compilation cannot delay backend recovery.
- Android process fallback: persisted JobScheduler job 84532017 invokes `$HOME/myforever_android_watchdog.sh` every 15 minutes or later; it is enabled with `bash ~/myforever_service.sh watchdog-enable`. The recovery script also skips frontend builds. The Termux `termux-api` package was installed (no companion APK or sensitive permission); a one-shot JobScheduler marker ran successfully. The fallback is subject to Android scheduling restrictions and force-stop.
- Supervisor crash recovery: managed child PIDs and process start times are persisted privately. A restarted supervisor adopts only matching saved processes, avoiding needless server/tunnel restarts and rejecting PID reuse.

The live state before this additional layer was healthy: supervisor PID 21298, backend PID 21880, port 8000 returned the expected unauthenticated HTTP 401 challenge, authenticated readiness and SQLite were healthy, and Cloudflare metrics showed four active edges. The SQLite read-only `PRAGMA quick_check` returned `ok`. No user files or database rows were changed by the implementation.

## Implemented recovery layer

- The existing supervisor remains the sole backend/tunnel/process manager. Its `flock` and the manager's PID verification are retained.
- Boot and JobScheduler recovery prioritize the Python service and do not invoke Node/npm. React bundles are a deployment concern; when unavailable the backend can use its documented classic-UI fallback. Manual service starts may still build a stale bundle unless `MYFOREVER_SKIP_CLIENT_BUILD=1` is set.
- Backend crashes use bounded exponential delay with jitter; repeated local readiness failures trigger a backend-only restart after three failed 30-second probes. Database-unavailable and authentication-unverified results do not cause blind backend restarts.
- `myforever_service.sh start` launches the supervisor before any client build; a missing or stale React bundle is then built in the background (`scripts/build_client.sh --detach`, which releases the start lock), so a manual start is not delayed by Node/Vite either.
- Startup checks the persistent `shared` directory before starting services. Tunnel startup waits for a local HTTP listener. The tunnel remains optional to local access.
- Cloudflared reconnects normally while its process remains alive. An exited connector is retried with bounded jitter. If internet probes succeed but tunnel metrics report zero edges continuously for five minutes, only the managed tunnel is restarted. Public-route failure does not restart the backend.
- Every five minutes, low-cost device-side probes independently record local backend+database readiness, private Wi-Fi route availability, HTTPS internet reachability, loopback tunnel edge count, and the existing public hostname response. The public probe treats the expected root authentication challenge as reachable. Probe results do not carry a password or response body into state.
- Every 60 seconds, the supervisor samples `/proc/meminfo`, storage, memory PSI (`/proc/pressure/memory`) and the kernel OOM counter (`/proc/vmstat`) where accessible. It records RSS/peak RSS for the known managed backend and tunnel PIDs. SQLite is identified as embedded in the backend. Local inference RSS is read from the existing authenticated health API; model-weight memory is not inferred from process RSS.
- Pressure states: warning below the configured `MYFOREVER_LOW_MEMORY_WARNING_MB` threshold (default 256 MiB), critical below 160 MiB, and unavailable when the kernel metric cannot be read. No unrelated Android processes are killed. The existing model activation guard still checks its model-specific minimum available memory (currently 1,200 MiB); new document-index jobs are deferred below `MYFOREVER_OPTIONAL_JOB_MIN_MEMORY_MB` (default 256 MiB). The deferred indexing request is returned as an error for the user to retry; it is not silently queued. There is no automatic model loading at boot.
- Health Endpoint now shows supervisor recovery state, restart counters, last recovery and successful readiness times, network-layer classification, service memory measurements, and a bounded recent-event list. It is behind the existing authentication because `/api/health` is authenticated.
- `bash ~/myforever_service.sh health` includes the last persisted recovery/connectivity summary. The existing `status`, `logs`, `restart`, `recovery-test`, and `diagnose` commands remain available.

The state journal stores no prompts, user content, database paths, passwords, API keys, tunnel token, or raw process command lines. If the state filesystem becomes unavailable/full, state writes report an unavailable status and do not terminate the supervisor. Logs are diagnostic only; they do not grant management control.

## Terminal shells survive backend restarts

- **Process model.** `lan_host.py` starts `pty_host.py` (the shell host) before `server.py`. The host owns the terminal shells (PTYs), their 1 MiB output buffers with sequence numbers and terminal modes. The server keeps tickets, controller leases, sign-in renewal, flow control and the browser WebSocket, and mirrors each shell's output from the host (`RemoteSession` in `dev_terminal.py`).
- **Restart.** When the backend restarts (crash, failed health checks, `myforever_service.sh restart`/`deploy` (a hand-over: see "Zero-downtime restarts and deploys"), a server-only deploy), the new server lists the host's shells, mirrors them again, and browsers reconnect and resume from their last sequence number. Running commands (Codex, builds) keep running.
- **What still ends shells.** Stopping the whole service (`myforever_service.sh stop`), the host exiting or being killed, Android killing Termux, a reboot, and **a deploy that changes `pty_host.py`, `pty_protocol.py` or the `Session` class in `dev_terminal.py`**: restart the supervisor for those (`stop` then `start`, from the Termux app), which ends every shell. A deploy that changes only other server files keeps them.
- **Security.** The host listens only on a Unix socket (`~/.local/state/myforever/pty-host.sock`, mode 0600 in a 0700 directory), never a TCP port. The server connects only to a socket owned by the same user in a private directory, and only when both speak the same protocol version (`pty_protocol.PROTOCOL`). On Linux the host also checks the connecting process's user. Server secrets are removed from the host's environment.
- **Fallback.** Without a host (`MYFOREVER_PTY_HOST=0`, `pty_host.py` missing, a different protocol version, or the server started without the supervisor) the server runs shells itself, as before, and they end with it. `GET /api/dev/status` reports `persistentSessions`.
- **Supervision.** If the host exits, the supervisor records a `shell_host_exited` WARN and starts it again. A host left running by a supervisor that was killed is kept, with its shells, and stopped with the service.

## Zero-downtime restarts and deploys

- **Hand-over.** `myforever_service.sh restart`/`deploy` send SIGUSR1 to the supervisor. Instead of stopping
  `server.py` and then starting a new one (port 8000 closed for several seconds), `lan_host.handover_server` starts
  the new server first with `MYFOREVER_READY_FILE` set. Both servers listen on port 8000 at once (`SO_REUSEPORT`,
  `handover.enable_reuse_port`). The new server binds as its last startup step, after imports and the database, and
  writes the ready file (its pid) just before serving. Only then does the supervisor send SIGTERM to the old server.
- **Drain.** On SIGTERM `server.py` stops its accept loop, closes terminal sockets with 1012 (browsers reconnect at
  once, to the new server; shells keep running in the shell host), takes any connections already queued on its socket
  and then closes it, and waits up to `MYFOREVER_DRAIN_SECONDS` (default 15, 1–60) for ordinary requests in progress
  (uploads, downloads, API calls) to finish. WebSockets are not waited for; they reconnect.
- **AI answers in progress.** Slow AI requests run as background jobs (`jobs.py`) that live in one server's memory,
  while the browser polls `/api/jobs/<id>`. On SIGTERM the old server writes every job it knows to a private file
  (`~/.local/state/myforever/jobs/<id>.json`, mode 0600) before it stops answering, keeps running until its jobs
  finish (at most `MYFOREVER_JOB_DRAIN_SECONDS`, default 600, 0–900; it no longer holds the port), and writes each
  result as it finishes. The new server answers polls for those ids from the files, and with 503 (the browser retries)
  while the previous server is still running and may own the job. Files are removed 10 minutes after the result, or
  when their server ended without finishing. Local models run in their own detached `llama-server`, which the new
  server finds again, so a hand-over does not unload them.
- **The supervisor does not wait for the old server.** It sends SIGTERM and moves on (`lan_host.retire`); each pass
  of its loop forgets old servers that exited and kills one still running past its drain, job drain and a 10 s grace
  (`reap_retired`). Stopping the supervisor stops them too. `restart`/`deploy` therefore return as soon as the new
  server serves.
- **Failure keeps the old server.** If the new server exits during startup or is not ready within
  `SERVER_START_TIMEOUT` (120 s), it is stopped and the old server keeps serving: a broken deploy no longer causes an
  outage. The outcome is in `~/.local/state/myforever/handover.json` (outcome, message, pids, seconds; no secrets) and
  the journal (`handover_succeeded` / `handover_failed`).
- **Run once.** Hosted-app recovery waits for the primary lock (`server-primary.lock`, `fcntl.flock`), which the old
  server holds until it exits, so the two servers never recover apps at the same time. SQLite is already in WAL mode
  with a 5 s busy timeout, so the brief overlap is safe.
- **No accidental twins.** With `SO_REUSEPORT` a second server could share the port silently. `server.py` refuses to
  start when the port already answers, unless the supervisor started it for a hand-over (ready file set).
- **Deploy.** `deploy` refuses when tracked files have local changes, runs `git pull --ff-only`, compiles the changed
  Python files (a file that does not compile stops the deploy before any restart and prints the `git reset --hard`
  to go back), rebuilds the client only when `client/` changed, then hands over and reports the result. It lists
  changed supervisor/shell-host files, which need a full restart (ends shells) to take effect.
- **Old browser tabs.** `scripts/build_client.sh` keeps the previous build's files (from its manifest, one build back)
  beside the new ones, so a page opened before a deploy can still load screens it has not opened yet.
- **Compatibility.** The supervisor writes `supervisor.json` (pid, `handover`) at start; `restart`/`deploy` use the
  old stop-then-start, with a message, when the running supervisor predates hand-over or the system has no
  `SO_REUSEPORT`. `MYFOREVER_HANDOVER=0` turns hand-over off. Windows has neither and keeps the old behaviour.
- **No connection caught in the closing socket (Linux).** The kernel spreads new connections over both sockets, and
  one queued on the old socket in the instant it closes is reset (CI hit this once in a few thousand requests). The new
  server therefore attaches a one-instruction classic BPF program to the port's `SO_REUSEPORT` group
  (`handover.steer_new_connections`, `SO_ATTACH_REUSEPORT_CBPF`, unprivileged) that sends every new connection to it,
  so the old socket receives none before it closes. Measured: without it the old socket took 34 of 64 new
  connections, with it none. Once the old socket is gone the program falls back to the kernel's normal choice. Where
  it is unavailable the hand-over still works, with that rare reset (browsers and cloudflared retry). macOS never
  showed it.
- **Limits.** The supervisor, the shell host and Android killing Termux are not covered.
- **Memory.** Each server uses about 40 MB after start (measured on Linux), so the overlap costs about 40 MB more
  for a second, or for as long as the old server finishes AI answers.
- **Verified** with the real supervisor and shell host on macOS (hand-over in 0.3 s, 1,851 requests during the switch,
  none failed) and on Linux 6.12 in a container (0.4 s, 2,062 requests, none failed); in both a shell loop kept
  counting and was listed by the new server. On Linux, 20 hand-overs in a row under 8 busy clients answered 23,444
  requests with none failed. A background job started on the old server was answered after the hand-over with no
  poll told it was gone. `deploy` finishes cleanly when the pull rewrites `myforever_service.sh` itself (git replaces
  the file, so the running bash keeps reading the old one). Not yet verified on the Android tablet. Tests:
  `tests/test_handover.py`, `tests/test_deploy_command.py`.

## Outage recording

The supervisor (`lan_host.py`) records every gap in its own life, so an outage leaves a trace even when nothing could run during it:

- **Heartbeat.** Every 30 seconds it saves `lastHeartbeat` in `reliability.json`: time, PID, whether it runs the backend and tunnel, the last free-memory sample, memory pressure, the kernel OOM counter, the network classification and the tunnel edge count. No secrets or content.
- **Kill detection (`unclean_stop`).** It sets `cleanShutdown` to false at start and true only in its shutdown handler. A SIGKILL, Android killing Termux, a frozen app that is later killed, or power loss skips that handler. On the next start, the gap from the last heartbeat to now is recorded as an ERROR `unclean_stop` outage with the last heartbeat's state. A journal written before this feature (no flag) never produces a false outage.
- **Pause detection (`paused`).** The loop wakes every 3 seconds. If the wall clock jumped more than 60 seconds between two passes, Android paused or suspended the process (Doze, deep sleep, a frozen Termux) and it later resumed; that is recorded as a WARN `paused` outage.
- **Where to read them.** Outages are kept in their own list (newest 50) so routine events never push them out. The Logs page shows them under the `outages` source and the journal's events under `reliability`; `/api/health` returns the newest 10 as `reliability.outages` with `reliability.lastHeartbeat`. The Logs page `supervisor` source now reads `~/.local/state/myforever/supervisor.log` (the service manager's log; it used to read `myserver.log`, which only `start_myserver.sh` writes, under `manual-start` now) and `android-watchdog` shows the JobScheduler fallback log.
- **What it cannot tell.** Nothing inside Termux runs while Android has killed it, so the exact kill reason is not visible to the app. Read it from a computer over adb (Wireless debugging): `adb shell dumpsys activity exit-info com.termux`, and match its timestamps with the outage. Heartbeats are 30 seconds apart, so the recorded start of an `unclean_stop` can be up to 30 seconds early.
- **Deploying it.** The change is in the supervisor, so restart it, not only the backend: `bash ~/myforever_service.sh stop` then `start`, from the Termux app (stopping ends browser terminal sessions). Recording starts with the new supervisor; outages before it are not backfilled, because the old supervisor saved no heartbeat. The `supervisor`, `reliability` and `android-watchdog` sources show their existing content at once.

## Connectivity classification and actions

| Observed condition | Recorded state | Action |
| --- | --- | --- |
| Local API/readiness fails | `backend_unhealthy` / `database_unavailable` | Wait for threshold; restart only the managed backend after repeated backend failures. A database failure is reported and not “fixed” by deleting/resetting SQLite. |
| Wi-Fi route unavailable | `wifi_unavailable` | Keep the backend and current proxy during the existing 12-second grace; rebind the LAN proxy when a private Wi-Fi address returns. Public/tunnel state is checked separately. |
| Wi-Fi works, internet probe fails | `internet_unavailable` | Leave backend and tunnel process alone; cloudflared gets its normal reconnect opportunity. |
| Internet works, no tunnel edges | `tunnel_disconnected` | Allow five minutes for cloudflared's normal reconnect, then restart only the managed connector, with backoff. |
| Tunnel edges exist, public hostname fails | `public_hostname_unreachable` | Report a likely ingress/hostname/public-route issue; do not restart a healthy local backend or change DNS/tunnel identity. |
| Public probe responds but local readiness fails | `backend_unhealthy` plus the public status field | Report the discrepancy; backend readiness policy applies independently. |
| Optional AI is missing/unloaded | AI runtime reports stopped/unavailable | Core file hosting remains independent. Model loading is user-triggered and guarded by available RAM. |

The device's public-hostname probe is **not an independent external monitor**. It runs on the tablet and cannot run after Termux/device power is lost.

## Android recovery boundaries

A process watchdog and health monitor inside Termux share the same Android app/process boundary. If Android force-stops Termux, kills all Termux processes, or the tablet loses power, `lan_host.py` cannot recover itself. Termux:Boot can start the manager after a supported Android boot broadcast, but it is not a watchdog for an app process killed while Android remains running. Android may suppress boot/background launches after force-stop until the user opens Termux again.

The installed Termux build is `googleplay.2026.10.09`; upstream states that this Play build has merged Termux:Boot functionality into the main app, so the absence of a separate `com.termux.boot` package is expected. The executable hook exists and a manual invocation was idempotent. A physical reboot was not performed, so boot-broadcast delivery remains **not verified**. Other Termux builds may still require the Termux:Boot add-on from the same APK signing source; open it once and keep `~/.termux/boot/10-myforever.sh` executable. Never mix APK signing sources. The shell could not read Samsung/Android battery-exemption settings due permission restrictions.

Manual Android setup:

1. Android Settings → Apps → Termux → Battery: choose **Unrestricted** / **Allow background activity**, if offered.
2. On Samsung, add Termux (and Termux:Boot if installed) to **Never auto sleeping apps** under Battery / Background usage limits. Do not disable Android security controls globally.
3. Keep Termux's persistent notification/service visible if the build offers it. Do not swipe away or force-stop Termux as an ordinary shutdown method.
4. `termux-wake-lock` is present and the manager requests it at startup. Its OS-held state was not independently measurable in this audit. Use `termux-wake-unlock` after `bash ~/myforever_service.sh stop` when the tablet should sleep. A wake lock can increase battery drain and heat; it does not prevent Android from killing Termux or power loss.
5. A reboot before the first unlock may leave credential-encrypted Termux files unavailable. The server password, SQLite DB and app data are in Termux's private app storage, so boot recovery should be expected only after Android has unlocked user storage. This device's actual locked-boot behavior was not tested.
6. Automatic power-on when charging after battery depletion is a device/firmware feature. It was not verified and is not controlled by this software; do not assume it happens.

Tasker/MacroDroid-style automation was not installed. On stock Android, an automation app may launch a permitted boot action, but cannot reliably observe or restart a force-stopped Termux UID, bypass first-unlock storage, or power on a dead tablet. Root-only init/boot modifications were not used.

## Independent monitoring and optional standby

No external uptime or notification provider is configured. To receive an alert independent of the tablet, configure an uptime checker on another system to request your public hostname (for example `https://files.example.com/`) at a reasonable interval (for example, 2–5 minutes), accept the existing HTTP 401 password challenge as “origin reachable,” and alert after 3 consecutive failures with a recovery notification. Do not provide it credentials or a private file URL. This only alerts; it cannot restart Termux or power on the tablet. A second host is optional: it should monitor first, and only serve read-only/static fallback content until a deliberate promotion with an explicit data-sync and split-brain plan. Automatic failover and data replication are not implemented.

## Safe commands

```sh
bash ~/myforever_service.sh status
bash ~/myforever_service.sh health
bash ~/myforever_service.sh logs
bash ~/myforever_service.sh recovery-test
bash ~/myforever_service.sh restart   # restarts only supervisor-managed backend
bash ~/myforever_service.sh stop      # stops owned backend/proxy/mDNS/tunnel
bash ~/myforever_service.sh start
termux-wake-lock
termux-wake-unlock
```

For the earlier reliability rollout, see its backup directory in the earlier report. For the final edge-audit code changes, the exact pre-deployment files are in `$HOME/.local/state/myforever/reliability-backups/edge-audit-20261020-170354/`. Disable the JobScheduler fallback first, then restore the pre-edge-audit code and boot hook:

```sh
B="$HOME/.local/state/myforever/reliability-backups/edge-audit-20261020-170354"
bash "$HOME/myforever_service.sh" watchdog-disable
bash "$HOME/myforever_service.sh" stop
cp -p "$B/lan_host.py" "$HOME/lan_host.py"
cp -p "$B/live-reliability_state.predeploy.py" "$HOME/reliability_state.py"
cp -p "$B/myforever_service.sh" "$HOME/myforever_service.sh"
cp -p "$B/10-myforever.sh" "$HOME/.termux/boot/10-myforever.sh"
bash "$HOME/myforever_service.sh" start
```

The backup also contains a consistent copy of SQLite at `$B/platform.sqlite3`, but this change made no schema or database-content changes; do not restore it for an ordinary code rollback. The new journal/module is additive and can remain present. DNS, Cloudflare token/configuration, and tunnel identity were not changed.

## Verification status and limits

- **PASS:** Existing full suite, including connectivity classification, bounded jitter, atomic/private state, log retention helper, process RSS availability, optional-work memory gate, and authenticated health payload checks.
- **PASS:** Python compilation, manager and boot shell syntax, inline UI JavaScript syntax, and `git diff --check`.
- **PASS:** Read-only live service check before activation: local unauthenticated HTTP 401, authenticated API+SQLite readiness, four tunnel metric edges, SQLite `quick_check=ok`.
- **NOT TESTED:** Live backend kill, tunnel termination, Wi-Fi interruption, repeated crash loop, memory exhaustion, physical reboot, force-stop, locked boot, and battery-depletion recovery during this additional layer. These could interrupt the public service or damage device availability; the supervisor crash recovery had been exercised in the earlier reliability pass, but is not claimed as a new test here.
- **NOT CONFIGURED:** Independent external uptime alerting; no provider credentials/integration are present.

### Recovery incident observed 2026-12-09

At the time of the user-visible outage, both the supervisor and port-8000 backend were absent. The process-internal supervisor therefore could not recover itself. Job 84532017 was still registered at 900000 ms and its log showed periodic executions. During the recovery attempt, the scheduled invocation found the start lock held by the manual start already in progress and correctly avoided a duplicate. The manual start synchronously rebuilt the stale React bundle before launching the supervisor; this added avoidable recovery delay. Boot and scheduled recovery now set `MYFOREVER_SKIP_CLIENT_BUILD=1` to avoid that dependency. The original reason the supervisor disappeared was not recorded at the time (outage recording now covers this; see "Outage recording"), so it cannot be attributed confidently to an application crash versus Android/process termination. JobScheduler timing is a minimum interval, not an immediate restart guarantee; force-stop and whole-device power loss remain outside this recovery mechanism.

Typical backend restart is designed to begin after roughly 1.6–2.4 seconds of initial jitter plus the polling/startup time; subsequent retries follow the existing 2/4/8/16/32/60-second schedule with ±20% jitter. Health-check-triggered recovery waits up to three 30-second failures first. Tunnel process-exit retries start around 16–24 seconds and back off to five minutes; a live connector with no edges is observed for five minutes before a tunnel-only restart. These are policy windows, not measured end-to-end recovery guarantees. Android scheduling, model memory pressure, DB recovery, DNS, network availability, and app startup can extend them.
