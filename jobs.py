"""Background jobs for slow requests (local inference, OpenRouter) that can outlast the proxy's 100 s origin timeout.

A client that sends `"async": true` to a supported endpoint gets `202 {"jobId"}` at once and polls
`GET /api/jobs/<id>` until the job is done. The job runs the same handler code; its reply (status and JSON body) is
kept in memory for RESULT_TTL seconds. Requests without `async` behave exactly as before.

Hand-over (handover.py): jobs live in one server process, but after a zero-downtime restart the browser polls the
new one. When the old server is asked to stop it calls `export_for_handover()`: every job it knows, and each job
that finishes afterwards, is written to a private file under the state folder, and the old server keeps running
until its jobs finish. The new server answers polls for unknown ids from those files, and with 503 (the browser
retries) while the previous server is still running and may own the job.
"""
import os
import re
import secrets
import threading
import time

RESULT_TTL = 600
MAX_JOBS = 32
# Finished results kept at most (the oldest are dropped first), so a retry loop cannot pile up results in memory.
MAX_FINISHED = 64
_JOBS = {}
_LOCK = threading.Lock()
_EXPORT = {'dir': None}
_ID = re.compile(r'^[A-Za-z0-9_-]{8,64}$')
# Returned by get() for an id the previous server may own: the caller answers 503 so the browser retries.
PENDING = {'state': 'pending'}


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
        _JOBS[job_id] = {'finished': 0.0, 'status': None, 'body': None, 'started': now, 'startedAt': time.time()}

    def run():
        try:
            status, body = work()
        except Exception as exc:  # the handler already maps expected errors; this is a last resort
            print(f'Background job failed: {type(exc).__name__}')
            status, body = 500, {'error': 'The request failed. Check the server logs.'}
        with _LOCK:
            _JOBS[job_id].update(status=status, body=body, finished=time.monotonic(), finishedAt=time.time())
            if _EXPORT['dir'] is not None:
                _write(job_id, _JOBS[job_id])

    threading.Thread(target=run, name='api-job', daemon=True).start()
    return job_id


def _directory():
    import handover
    return handover.state_dir() / 'jobs'


def _write(job_id, job):
    import handover
    data = {'pid': os.getpid(), 'startedAt': job['startedAt'], 'state': 'done' if job['finished'] else 'running'}
    if job['finished']:
        data.update(status=job['status'], body=job['body'], finishedAt=job.get('finishedAt', time.time()))
    try:
        handover.write_json(_EXPORT['dir'] / f'{job_id}.json', data)
    except (OSError, TypeError, ValueError):
        pass


def _alive(pid):
    try:
        os.kill(int(pid), 0)
    except PermissionError:
        return True
    except (OSError, TypeError, ValueError):
        return False
    return True


def export_for_handover():
    """The server is stopping: hand every job to the next server through private files. Returns how many still run."""
    with _LOCK:
        _prune(time.monotonic())
        _EXPORT['dir'] = _directory()
        for job_id, job in _JOBS.items():
            _write(job_id, job)
        return sum(1 for job in _JOBS.values() if not job['finished'])


def running():
    with _LOCK:
        return sum(1 for job in _JOBS.values() if not job['finished'])


def _from_file(job_id):
    import handover
    path = _directory() / f'{job_id}.json'
    data = handover.read_json(path)
    if data is None:
        return None
    if data.get('state') == 'done':
        if time.time() - float(data.get('finishedAt') or 0) <= RESULT_TTL:
            return {'state': 'done', 'status': data.get('status') or 500, 'result': data.get('body')}
    elif _alive(data.get('pid')) and data.get('pid') != os.getpid():
        return {'state': 'running', 'elapsedSeconds': round(time.time() - float(data.get('startedAt') or 0), 1)}
    try:
        path.unlink()  # expired, or its server ended without finishing it
    except OSError:
        pass
    return None


def prune_handed_over():
    """Remove hand-over files that expired or whose server is gone; called once at server start."""
    try:
        names = [path.stem for path in _directory().glob('*.json')]
    except OSError:
        return
    for job_id in names:
        if _ID.match(job_id):
            _from_file(job_id)


def get(job_id):
    """`{"state": "running"}` or `{"state": "done", "status": <http status>, "result": <body>}`; None if unknown."""
    with _LOCK:
        _prune(time.monotonic())
        job = _JOBS.get(job_id) if isinstance(job_id, str) else None
        if job is None:
            if not isinstance(job_id, str) or not _ID.match(job_id):
                return None
            handed = _from_file(job_id)
            if handed is not None:
                return handed
            import handover
            # A previous server is still running (it holds the primary lock): the job may be its, not yet handed.
            handing_over = bool(os.environ.get(handover.READY_ENV)) and not handover.is_primary()
            return PENDING if handing_over else None
        if not job['finished']:
            return {'state': 'running', 'elapsedSeconds': round(time.monotonic() - job['started'], 1)}
        return {'state': 'done', 'status': job['status'], 'result': job['body']}
