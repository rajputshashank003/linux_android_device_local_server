# Performance report

Measurements for the UI and stability work. Numbers from the Mac (Apple silicon, SSD) unless noted; the tablet's
eMMC storage and slower CPU make the absolute numbers larger there, and the relative gains on disk-bound paths larger.
The baseline and method are in [AUDIT.md](AUDIT.md).

## Backend (Phase S2)

| Path | Before | After | How |
|---|---|---|---|
| Audit log write per request (`server_logs.record`) | 53 µs, under a global lock, on every request | 5 µs, no disk I/O on the request thread | Queue plus one writer thread, flushed every 1 s or 64 lines and at exit |
| `/api/logs` with ~10 MiB of history (`logs(200)`) | 75.5 ms per call | 4.2 ms per call (rest is service-log tails) | Recent events from an in-memory ring, seeded once from the files |
| `/api/health` recent errors | re-parsed the audit files on every 5 s poll | memory only | `recent_events(200)` |
| `/api/health/ready` (supervisor probe) | 7 `COUNT(*)` queries | `SELECT 1` | `app_db.ready()`; counts for the Health page are cached 10 s |
| SQLite connection setup | `resolve()` checks, `mkdir`, 2 `chmod`, WAL `PRAGMA` per connection | once per database file | `_PREPARED`; a deleted file is prepared again |
| Local model status | PID check and `/health` call on every poll; a `/proc` scan when the PID file is gone | reused for 2 s (10 s while no runtime is found); any load, unload or PID-file change probes again | `_runtime_probe` |
| `local_ai.logs()` | read the whole llama-server log | last 64 KiB | tail read |
| JSON, HTML, JS and CSS over the tunnel | uncompressed | gzip for replies of 1 KiB or more when accepted; built assets compressed once and cached | `FileHandler.reply` |

Method: a throwaway script (not committed) seeds 10 MiB of
activity history in a temporary `HOME` and times 2000 `record()` calls and 20 `logs(200)` calls against `main` and this
branch.

### Reviewed and not changed

- **One SQLite connection per thread.** The server starts one thread per request, so a per-thread connection would
  never be reused. Doing the one-time setup once per database gives the saving instead.
- **ETag/304 for clipboard history.** API replies are `Cache-Control: no-store` so private data never lands in the
  browser's disk cache. A browser only sends `If-None-Match` for responses it stored, so ETags would need weaker
  caching of private data. Gzip and the shared poll backoff cover most of the cost.
- **Combining the clipboard editor and history polls.** They read different endpoints (current text and history),
  so they are not duplicate requests.
- **Deltas for `/api/rag/status`.** It is polled only while an indexing job runs; not worth a new protocol.
- **HTTP/1.1 keep-alive.** Not enabled. The tunnel's connections to the origin are on loopback, where a new TCP
  connection costs well under a millisecond, and keep-alive would change behaviour for streaming and range downloads.

## Restart safety (Phase S2)

- The supervisor restarts the backend after **5** failed readiness probes with a **5 s** timeout (was 3 and 3 s).
- When readiness fails but `/api/health/live` still answers, the server is busy rather than stuck: it gets twice as
  many probes before a restart. A restart ends every open terminal, so it is the last resort.
