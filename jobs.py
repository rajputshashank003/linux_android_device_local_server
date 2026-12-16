"""Background jobs for slow requests (local inference, OpenRouter) that can outlast the proxy's 100 s origin timeout.

A client that sends `"async": true` to a supported endpoint gets `202 {"jobId"}` at once and polls
`GET /api/jobs/<id>` until the job is done. The job runs the same handler code; its reply (status and JSON body) is
kept in memory for RESULT_TTL seconds. Requests without `async` behave exactly as before.
"""
import secrets
import threading
import time

RESULT_TTL = 600
MAX_JOBS = 32
# Finished results kept at most (the oldest are dropped first), so a retry loop cannot pile up results in memory.
MAX_FINISHED = 64
_JOBS = {}
_LOCK = threading.Lock()


def _prune(now):
    for job_id in [key for key, job in _JOBS.items() if job['finished'] and now - job['finished'] > RESULT_TTL]:
        del _JOBS[job_id]
    finished = sorted((job['finished'], key) for key, job in _JOBS.items() if job['finished'])
    for _, job_id in finished[:max(0, len(finished) - MAX_FINISHED)]:
        del _JOBS[job_id]


def start(work):
    """Runs `work()` in a daemon thread. `work` returns (status, body). Returns the job id, or None when full."""
    now = time.monotonic()
    with _LOCK:
        _prune(now)
        if sum(1 for job in _JOBS.values() if not job['finished']) >= MAX_JOBS:
            return None
        job_id = secrets.token_urlsafe(18)
        _JOBS[job_id] = {'finished': 0.0, 'status': None, 'body': None, 'started': now}

    def run():
        try:
            status, body = work()
        except Exception as exc:  # the handler already maps expected errors; this is a last resort
            print(f'Background job failed: {type(exc).__name__}')
            status, body = 500, {'error': 'The request failed. Check the server logs.'}
        with _LOCK:
            _JOBS[job_id].update(status=status, body=body, finished=time.monotonic())

    threading.Thread(target=run, name='api-job', daemon=True).start()
    return job_id


def get(job_id):
    """`{"state": "running"}` or `{"state": "done", "status": <http status>, "result": <body>}`; None if unknown."""
    with _LOCK:
        _prune(time.monotonic())
        job = _JOBS.get(job_id) if isinstance(job_id, str) else None
        if job is None:
            return None
        if not job['finished']:
            return {'state': 'running', 'elapsedSeconds': round(time.monotonic() - job['started'], 1)}
        return {'state': 'done', 'status': job['status'], 'result': job['body']}
