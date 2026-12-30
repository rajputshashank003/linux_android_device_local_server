"""Cron Jobs: scheduled HTTP requests, health checks and JavaScript functions, with a complete run history.

Storage is SQLite (app_db schema v6: cron_jobs, cron_runs). History is never deleted: runs are kept forever and a
deleted job is only marked deleted, so its history stays readable (and the job can be restored). Run output is
capped instead (cron_runners.py), so one run stays small.

One scheduler thread runs in the server that holds the cron lock (state folder, `cron-scheduler.lock`). During a
zero-downtime hand-over (handover.py) the old server stops scheduling, waits a short time for runs in progress and
then releases the lock; the new server takes over. Each due run is also claimed with an atomic UPDATE of
`next_run_at`, so even two schedulers could never start the same run twice.

A run that is late by more than GRACE_SECONDS (the server was off, or Android suspended it) is recorded as a
"missed" entry; the job's `catch_up` setting decides whether one catch-up run follows. Runs still marked running
when a scheduler starts are recorded as interrupted.
"""
import json
import os
import re
import threading
import time
from datetime import datetime, timezone

import app_db
import cron_runners
import cron_schedule
import server_logs

KINDS = ("http", "health", "script")
HTTP_METHODS = ("GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS")
BODY_METHODS = ("POST", "PUT", "PATCH", "DELETE")
MAX_JOBS = 50
GRACE_SECONDS = 120
MAX_NAME = 80
MAX_HEADERS = 30
MAX_HEADER_VALUE = 4096
MAX_BODY = 64 * 1024
MAX_CODE = 64 * 1024
MAX_KEYWORD = 200
RECENT_RUNS = 20
MAX_RUN_PAGE = 100
MIB = 1024 * 1024
# The run queue (see "Running jobs"): sized for a phone or an old 4 GB tablet.
MAX_SCRIPTS = 1                      # Node scripts at a time (a sandboxed script takes about 60 MB)
MAX_QUEUE = 200                      # runs waiting across all jobs; beyond that scheduled runs are skipped
CATCH_UP_LIMIT = 24                  # "run every missed run" catches up at most this many, the latest ones
STARTUP_DELAY_SECONDS = 20           # catch-up runs wait this long after the scheduler starts
START_GAP_SECONDS = 0.5              # spacing between two run starts
QUEUE_POLL_SECONDS = 2
LOW_MEMORY_BYTES = 256 * MIB         # below this, one run at a time
SCRIPT_HEADROOM_BYTES = 48 * MIB     # a script needs its memory limit plus this free
MEMORY_WAIT_SECONDS = 600            # a script waits this long for memory, then it is skipped
STALE_QUEUE_SECONDS = 3600           # a scheduled run still queued after a restart this old is dropped
STOP_WAIT_SECONDS = 20
IDLE_WAIT_SECONDS = 30
MASK = "••••••"
SECRET_HEADER_RE = re.compile(r"(?i)auth|cookie|token|secret|key|password|signature|session")
HEADER_NAME_RE = re.compile(r"^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,100}$")
FAILED = ("failed", "timeout")
CATCH_UP_MODES = ("skip", "once", "all")
ALERTS_KEY = "cron.alerts"
DEFAULT_SCRIPT = """// Runs on the schedule. fetch, console and timers are available; return a value to keep it.
const response = await fetch('https://api.github.com/zen');
const text = await response.text();
console.log('GitHub says:', text);
return { status: response.status, text };
"""


def _workers_from_env():
    try:
        return max(1, min(4, int(os.environ.get("MYFOREVER_CRON_WORKERS", "2"))))
    except ValueError:
        return 2


WORKERS = _workers_from_env()            # runs at a time (MYFOREVER_CRON_WORKERS, 1-4)


class NotFound(LookupError):
    pass


class Conflict(RuntimeError):
    pass


def _now():
    return time.time()


def _iso(value):
    return datetime.fromtimestamp(value, timezone.utc).isoformat(timespec="seconds") if value is not None else None


# ---- Validation ----------------------------------------------------------------------------------------------------

def _text(value, label, limit, required=False):
    if value is None:
        value = ""
    if not isinstance(value, str):
        raise ValueError(f"{label} must be text.")
    if len(value) > limit:
        raise ValueError(f"{label} is limited to {limit:,} characters.")
    if required and not value.strip():
        raise ValueError(f"Enter {label.lower()}.")
    return value


def _int(value, label, low, high, default):
    if value is None or value == "":
        return default
    if isinstance(value, bool) or not isinstance(value, (int, float)) or int(value) != value:
        raise ValueError(f"{label} must be a whole number.")
    if not low <= value <= high:
        raise ValueError(f"{label} must be between {low} and {high}.")
    return int(value)


def _bool(value, default):
    return value if isinstance(value, bool) else default


def _headers(value, previous):
    if value is None:
        return []
    if not isinstance(value, list) or len(value) > MAX_HEADERS:
        raise ValueError(f"Use at most {MAX_HEADERS} headers.")
    old = {item["name"].lower(): item["value"] for item in previous}
    result = []
    for item in value:
        if not isinstance(item, dict):
            raise ValueError("Each header needs a name and a value.")
        name = _text(item.get("name"), "Header name", 100).strip()
        header_value = _text(item.get("value"), "Header value", MAX_HEADER_VALUE)
        if not name and not header_value:
            continue
        if not HEADER_NAME_RE.fullmatch(name):
            raise ValueError(f"“{name}” is not a valid header name.")
        if any(char in header_value for char in "\r\n\0"):
            raise ValueError(f"The value of {name} cannot contain line breaks.")
        if header_value == MASK:
            if name.lower() not in old:
                raise ValueError(f"Enter the value of the {name} header.")
            header_value = old[name.lower()]
        result.append({"name": name, "value": header_value})
    return result


def _http_config(data, previous, health):
    config = {"url": _text(data.get("url"), "URL", cron_runners.MAX_URL, required=True).strip()}
    cron_runners.check_url(config["url"])
    methods = ("GET", "HEAD") if health else HTTP_METHODS
    method = str(data.get("method") or "GET").upper()
    if method not in methods:
        raise ValueError(f"The method must be one of {', '.join(methods)}.")
    config["method"] = method
    config["headers"] = _headers(data.get("headers"), previous.get("headers", []))
    body = _text(data.get("body"), "The body", MAX_BODY)
    config["body"] = body if method in BODY_METHODS else ""
    config["timeout"] = _int(data.get("timeout"), "Timeout", 1, 60 if health else 120, 10 if health else 30)
    config["expectStatus"] = cron_runners.check_status_spec(_text(data.get("expectStatus"), "Expected status", 100) or "2xx")
    config["keyword"] = _text(data.get("keyword"), "Keyword", MAX_KEYWORD)
    mode = data.get("keywordMode") or "contains"
    if mode not in ("contains", "absent"):
        raise ValueError("Keyword check must be contains or absent.")
    config["keywordMode"] = mode
    config["caseSensitive"] = _bool(data.get("caseSensitive"), False)
    config["followRedirects"] = _bool(data.get("followRedirects"), True)
    config["insecureTls"] = _bool(data.get("insecureTls"), False)
    if health:
        config["maxMs"] = _int(data.get("maxMs"), "Slow limit", 0, 60000, 0)
    return config


def _script_config(data):
    code = _text(data.get("code"), "The code", MAX_CODE, required=True)
    return {"code": code, "timeout": _int(data.get("timeout"), "Timeout", 1, 120, 30),
            "memoryMb": _int(data.get("memoryMb"), "Memory limit", 16, 256, 64)}


def normalize(data, existing=None):
    """Validated job fields (config as a dict). `existing` (a public job with real header values) fills in masked
    secrets and unchanged fields. Raises ValueError with a message for the user."""
    if not isinstance(data, dict):
        raise ValueError("Invalid job.")
    existing = existing or {}
    kind = data.get("kind", existing.get("kind"))
    if kind not in KINDS:
        raise ValueError("Choose a job type: HTTP request, health check or JavaScript.")
    name = " ".join(_text(data.get("name", existing.get("name")), "Name", MAX_NAME, required=True).split())
    schedule = " ".join(_text(data.get("schedule", existing.get("schedule")), "Schedule", 200, required=True).split())
    parsed = cron_schedule.parse(schedule)
    zone_name = _text(data.get("timezone", existing.get("timezone")) or "UTC", "Timezone", 64)
    cron_schedule.get_zone(zone_name)
    raw_config = data.get("config", existing.get("config") or {})
    if not isinstance(raw_config, dict):
        raise ValueError("Invalid job settings.")
    previous = (existing.get("config") or {}) if existing.get("kind") == kind else {}
    config = _script_config(raw_config) if kind == "script" else _http_config(raw_config, previous, kind == "health")
    catch_up = data.get("catchUp", existing.get("catchUp", "once"))
    if catch_up not in CATCH_UP_MODES:
        raise ValueError("Missed runs can be skipped, run once, or each run again.")
    if catch_up == "all" and kind == "health":
        raise ValueError("Missed runs of a health check can be skipped or run once (an old check tells you nothing).")
    return {
        "name": name, "kind": kind, "schedule": parsed.expression, "timezone": zone_name, "config": config,
        "enabled": _bool(data.get("enabled"), existing.get("enabled", True)), "catch_up": catch_up,
        "retries": _int(data.get("retries", existing.get("retries")), "Retries", 0, 3, 0),
        "retry_delay": _int(data.get("retryDelay", existing.get("retryDelay")), "Retry delay", 5, 300, 30),
        "alert": _bool(data.get("alert"), existing.get("alert", True)),
        "alert_after": _int(data.get("alertAfter", existing.get("alertAfter")), "Alert after", 1, 10, 1),
        "pause_after": _int(data.get("pauseAfter", existing.get("pauseAfter")), "Pause after", 0, 100, 0),
    }


def _next_run(schedule, zone_name, after=None):
    upcoming = cron_schedule.next_times(schedule, cron_schedule.get_zone(zone_name),
                                        datetime.fromtimestamp(after if after is not None else _now(), timezone.utc), 1)
    return upcoming[0].timestamp() if upcoming else None


# ---- Public shapes --------------------------------------------------------------------------------------------------

def _masked(config):
    if "headers" not in config:
        return config
    return {**config, "headers": [{"name": item["name"], "value": MASK if SECRET_HEADER_RE.search(item["name"]) else item["value"],
                                   "secret": bool(SECRET_HEADER_RE.search(item["name"]))} for item in config["headers"]]}


def _target(kind, config):
    if kind == "script":
        return "JavaScript"
    return f"{config.get('method', 'GET')} {config.get('url', '')}"


def _describe(schedule):
    try:
        return cron_schedule.describe(schedule)
    except cron_schedule.CronError:
        return schedule


def _active(db, job_id=None):
    """job id -> set of "queued"/"running" for jobs with a run waiting or going (any server)."""
    sql = "SELECT job_id, status FROM cron_runs WHERE status IN ('queued','running')" + (" AND job_id=?" if job_id else "")
    found = {}
    for row in db.execute(sql, (job_id,) if job_id else ()):
        found.setdefault(row["job_id"], set()).add(row["status"])
    return found


def _job(row, secrets=False, active=None):
    config = json.loads(row["config"] or "{}")
    return {
        "id": row["id"], "name": row["name"], "kind": row["kind"], "schedule": row["schedule"],
        "description": _describe(row["schedule"]), "timezone": row["timezone"],
        "config": config if secrets else _masked(config), "target": _target(row["kind"], config),
        "enabled": bool(row["enabled"]), "catchUp": row["catch_up"], "retries": row["retries"],
        "retryDelay": row["retry_delay"], "alert": bool(row["alert"]), "alertAfter": row["alert_after"],
        "pauseAfter": row["pause_after"], "pausedReason": row["paused_reason"],
        "nextRunAt": _iso(row["next_run_at"]) if row["enabled"] and row["deleted_at"] is None else None,
        "lastRunAt": _iso(row["last_run_at"]), "lastStatus": row["last_status"],
        "consecutiveFailures": row["consecutive_failures"], "healthState": row["health_state"],
        "stateChangedAt": _iso(row["state_changed_at"]), "createdAt": _iso(row["created_at"]),
        "updatedAt": _iso(row["updated_at"]), "deletedAt": _iso(row["deleted_at"]),
        "running": "running" in (active or {}).get(row["id"], ()), "queued": "queued" in (active or {}).get(row["id"], ()),
    }


def _run(row, full=False):
    result = {
        "id": row["id"], "jobId": row["job_id"], "trigger": row["trigger"], "status": row["status"],
        "scheduledFor": _iso(row["scheduled_for"]), "queuedAt": _iso(row["queued_at"]), "startedAt": _iso(row["started_at"]),
        "finishedAt": _iso(row["finished_at"]), "attempts": row["attempts"], "durationMs": row["duration_ms"],
        "httpStatus": row["http_status"], "summary": row["summary"],
    }
    if full:
        result.update(output=row["output"], error=row["error"])
    return result


# ---- Storage --------------------------------------------------------------------------------------------------------

def _row(db, job_id, include_deleted=False):
    row = db.execute("SELECT * FROM cron_jobs WHERE id=?" + ("" if include_deleted else " AND deleted_at IS NULL"),
                     (job_id,)).fetchone()
    if row is None:
        raise NotFound("Cron job not found")
    return row


def _job_id(value):
    text = str(value)
    if not text.isdigit() or len(text) > 18:
        raise NotFound("Cron job not found")
    return int(text)


def _recent(db, job_id):
    rows = db.execute("SELECT id,status,COALESCE(started_at,queued_at) AS at,duration_ms FROM cron_runs WHERE job_id=? "
                      "ORDER BY id DESC LIMIT ?", (job_id, RECENT_RUNS)).fetchall()
    return [{"id": row["id"], "status": row["status"], "startedAt": _iso(row["at"]),
             "durationMs": row["duration_ms"]} for row in reversed(rows)]


def list_jobs(deleted=False):
    with app_db.connection() as db:
        rows = db.execute("SELECT * FROM cron_jobs WHERE deleted_at IS " + ("NOT NULL ORDER BY deleted_at DESC" if deleted
                          else "NULL ORDER BY enabled DESC, next_run_at IS NULL, next_run_at, id")).fetchall()
        active = _active(db)
        return [{**_job(row, active=active), "recent": _recent(db, row["id"])} for row in rows]


def _stats(db, job_id):
    now = _now()

    def uptime(seconds):
        counts = dict(db.execute("SELECT status, COUNT(*) FROM cron_runs WHERE job_id=? AND started_at>=? AND status IN "
                                 "('success','failed','timeout') GROUP BY status", (job_id, now - seconds)).fetchall())
        total = sum(counts.values())
        return round(counts.get("success", 0) * 100 / total, 2) if total else None

    totals = dict(db.execute("SELECT status, COUNT(*) FROM cron_runs WHERE job_id=? GROUP BY status", (job_id,)).fetchall())
    average = db.execute("SELECT AVG(duration_ms) FROM (SELECT duration_ms FROM cron_runs WHERE job_id=? AND status IN "
                         "('success','failed','timeout') ORDER BY id DESC LIMIT 50)", (job_id,)).fetchone()[0]
    return {"uptime24h": uptime(86400), "uptime7d": uptime(7 * 86400), "averageMs": round(average) if average is not None else None,
            "runs": sum(totals.values()), "successes": totals.get("success", 0),
            "failures": sum(totals.get(status, 0) for status in ("failed", "timeout", "interrupted"))}


def get_job(job_id):
    job_id = _job_id(job_id)
    with app_db.connection() as db:
        row = _row(db, job_id, include_deleted=True)
        return {**_job(row, active=_active(db, job_id)), "recent": _recent(db, job_id), "stats": _stats(db, job_id),
                "upcoming": preview(row["schedule"], row["timezone"], 5).get("next", []) if row["enabled"] and row["deleted_at"] is None else []}


def _job_with_secrets(db, job_id):
    return _job(_row(db, job_id), secrets=True)


def create_job(data):
    fields = normalize(data)
    now = _now()
    with app_db.connection() as db:
        count = db.execute("SELECT COUNT(*) FROM cron_jobs WHERE deleted_at IS NULL").fetchone()[0]
        if count >= MAX_JOBS:
            raise Conflict(f"You can have up to {MAX_JOBS} cron jobs. Delete one first.")
        next_run = _next_run(fields["schedule"], fields["timezone"]) if fields["enabled"] else None
        cursor = db.execute(
            "INSERT INTO cron_jobs(name,kind,schedule,timezone,config,enabled,catch_up,retries,retry_delay,alert,"
            "alert_after,pause_after,next_run_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (fields["name"], fields["kind"], fields["schedule"], fields["timezone"], json.dumps(fields["config"]),
             int(fields["enabled"]), fields["catch_up"], fields["retries"], fields["retry_delay"], int(fields["alert"]),
             fields["alert_after"], fields["pause_after"], next_run, now, now))
        job_id = cursor.lastrowid
    _STATE.wake.set()
    return get_job(job_id)


def update_job(job_id, data):
    job_id = _job_id(job_id)
    with app_db.connection() as db:
        existing = _job_with_secrets(db, job_id)
        fields = normalize(data, existing)
        row = _row(db, job_id)
        timing_changed = (fields["schedule"], fields["timezone"], fields["enabled"]) != (row["schedule"], row["timezone"], bool(row["enabled"]))
        next_run = row["next_run_at"]
        if timing_changed or (fields["enabled"] and next_run is None):
            next_run = _next_run(fields["schedule"], fields["timezone"]) if fields["enabled"] else None
        health_reset = fields["kind"] != row["kind"]
        db.execute(
            "UPDATE cron_jobs SET name=?,kind=?,schedule=?,timezone=?,config=?,enabled=?,catch_up=?,retries=?,"
            "retry_delay=?,alert=?,alert_after=?,pause_after=?,next_run_at=?,updated_at=?,"
            "paused_reason=CASE WHEN ? THEN '' ELSE paused_reason END,"
            "health_state=CASE WHEN ? THEN '' ELSE health_state END WHERE id=?",
            (fields["name"], fields["kind"], fields["schedule"], fields["timezone"], json.dumps(fields["config"]),
             int(fields["enabled"]), fields["catch_up"], fields["retries"], fields["retry_delay"], int(fields["alert"]),
             fields["alert_after"], fields["pause_after"], next_run, _now(), int(fields["enabled"]), int(health_reset),
             job_id))
    _STATE.wake.set()
    return get_job(job_id)


def set_state(job_id, action):
    """pause | resume | delete (soft: history is kept) | restore (comes back paused)."""
    job_id = _job_id(job_id)
    now = _now()
    with app_db.connection() as db:
        row = _row(db, job_id, include_deleted=action == "restore")
        if action == "pause":
            db.execute("UPDATE cron_jobs SET enabled=0,next_run_at=NULL,paused_reason='',updated_at=? WHERE id=?", (now, job_id))
        elif action == "resume":
            db.execute("UPDATE cron_jobs SET enabled=1,next_run_at=?,paused_reason='',consecutive_failures=0,updated_at=? "
                       "WHERE id=?", (_next_run(row["schedule"], row["timezone"]), now, job_id))
        elif action == "delete":
            db.execute("UPDATE cron_jobs SET deleted_at=?,enabled=0,next_run_at=NULL,updated_at=? WHERE id=?", (now, now, job_id))
        elif action == "restore":
            if row["deleted_at"] is None:
                raise Conflict("This job is not deleted.")
            count = db.execute("SELECT COUNT(*) FROM cron_jobs WHERE deleted_at IS NULL").fetchone()[0]
            if count >= MAX_JOBS:
                raise Conflict(f"You can have up to {MAX_JOBS} cron jobs. Delete one first.")
            db.execute("UPDATE cron_jobs SET deleted_at=NULL,enabled=0,next_run_at=NULL,paused_reason='',updated_at=? "
                       "WHERE id=?", (now, job_id))
        else:
            raise ValueError("Unknown action.")
    _STATE.wake.set()
    return get_job(job_id)


def list_runs(job_id, before=None, limit=50, status=None):
    job_id = _job_id(job_id)
    limit = max(1, min(MAX_RUN_PAGE, int(limit) if str(limit).isdigit() else 50))
    clauses, params = ["job_id=?"], [job_id]
    if before:
        if not str(before).isdigit():
            raise ValueError("Invalid page.")
        clauses.append("id<?")
        params.append(int(before))
    if status == "failed":
        clauses.append("status IN ('failed','timeout','interrupted')")
    elif status == "success":
        clauses.append("status='success'")
    elif status not in (None, "", "all"):
        raise ValueError("Unknown status filter.")
    with app_db.connection() as db:
        _row(db, job_id, include_deleted=True)
        rows = db.execute(f"SELECT * FROM cron_runs WHERE {' AND '.join(clauses)} ORDER BY id DESC LIMIT ?",
                          (*params, limit + 1)).fetchall()
    return {"runs": [_run(row) for row in rows[:limit]], "hasMore": len(rows) > limit}


def _run_id(value):
    text = str(value)
    if not text.isdigit() or len(text) > 18:
        raise NotFound("Run not found")
    return int(text)


def get_run(run_id):
    with app_db.connection() as db:
        row = db.execute("SELECT * FROM cron_runs WHERE id=?", (_run_id(run_id),)).fetchone()
    if row is None:
        raise NotFound("Run not found")
    return _run(row, full=True)


_HISTORY = {"at": 0.0, "value": None}


def history_size():
    """Run count and stored bytes, cached for a minute (it scans the whole history)."""
    if _HISTORY["value"] is not None and time.monotonic() - _HISTORY["at"] < 60:
        return _HISTORY["value"]
    with app_db.connection() as db:
        count, size = db.execute("SELECT COUNT(*), COALESCE(SUM(LENGTH(output)+LENGTH(summary)+LENGTH(error)),0) "
                                 "FROM cron_runs").fetchone()
    _HISTORY.update(at=time.monotonic(), value={"runs": count, "bytes": size})
    return _HISTORY["value"]


def preview(schedule, zone_name, count=5):
    try:
        parsed = cron_schedule.parse(schedule)
        zone = cron_schedule.get_zone(zone_name or "UTC")
    except cron_schedule.CronError as exc:
        return {"valid": False, "error": str(exc), "description": "", "next": []}
    count = max(1, min(cron_schedule.MAX_PREVIEW, int(count) if str(count).isdigit() else 5))
    upcoming = cron_schedule.next_times(parsed, zone, datetime.now(timezone.utc), count)
    return {"valid": True, "error": "" if upcoming else "This schedule never runs (for example 30 February).",
            "description": cron_schedule.describe(parsed), "expression": parsed.expression,
            "next": [moment.isoformat(timespec="seconds") for moment in upcoming]}


# ---- Alerts settings ------------------------------------------------------------------------------------------------

def _alert_settings():
    with app_db.connection() as db:
        row = db.execute("SELECT value FROM settings WHERE key=?", (ALERTS_KEY,)).fetchone()
    try:
        data = json.loads(row["value"]) if row else {}
    except ValueError:
        data = {}
    return {"url": data.get("url", ""), "format": data.get("format", "json"), "enabled": bool(data.get("enabled", True))}


def alerts_public():
    settings = _alert_settings()
    host = ""
    if settings["url"]:
        try:
            host = cron_runners.check_url(settings["url"]).hostname
        except ValueError:
            host = "invalid URL"
    return {"configured": bool(settings["url"]), "enabled": settings["enabled"], "format": settings["format"], "host": host}


def save_alerts(data):
    if not isinstance(data, dict):
        raise ValueError("Invalid alert settings.")
    current = _alert_settings()
    url = data.get("url", MASK)
    if url == MASK:
        url = current["url"]
    url = _text(url, "Webhook URL", cron_runners.MAX_URL).strip()
    if url:
        cron_runners.check_url(url)
    fmt = data.get("format", current["format"])
    if fmt not in ("json", "text"):
        raise ValueError("The alert format must be json or text.")
    value = json.dumps({"url": url, "format": fmt, "enabled": _bool(data.get("enabled"), current["enabled"])})
    with app_db.connection() as db:
        db.execute("INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET "
                   "value=excluded.value, updated_at=excluded.updated_at", (ALERTS_KEY, value, _now()))
    return alerts_public()


def test_alert():
    settings = _alert_settings()
    if not settings["url"]:
        raise ValueError("Add a webhook URL first.")
    ok, message = cron_runners.send_alert(settings["url"], settings["format"], "YouNode cron test",
                                          "Alerts from your cron jobs will arrive here.", {"event": "cron.test"})
    return {"ok": ok, "message": message}


def _send_alert(job, run_id, result, event, paused):
    settings = _alert_settings()
    if not settings["url"] or not settings["enabled"]:
        return
    if event == "failure":
        title = f"YouNode: {job['name']} is failing"
        text = (f"{result['summary']}\nFailed {job['failures']} time{'s' if job['failures'] != 1 else ''} in a row."
                + (" The job is now paused." if paused else ""))
    else:
        title = f"YouNode: {job['name']} recovered"
        text = result["summary"]
    details = {"event": f"cron.{event}", "job": {"id": job["id"], "name": job["name"], "kind": job["kind"]},
               "run": {"id": run_id, "status": result["status"], "httpStatus": result.get("httpStatus"),
                       "durationMs": result.get("durationMs")}}

    def deliver():
        ok, _message = cron_runners.send_alert(settings["url"], settings["format"], title, text, details)
        server_logs.record("cron.alert", None, action=event, outcome="sent" if ok else "failed")

    threading.Thread(target=deliver, name="cron-alert", daemon=True).start()


# ---- Running jobs: a persistent queue and a small worker pool -------------------------------------------------------
#
# Every run is a cron_runs row and the "queued" rows are the queue, so waiting runs survive a restart and the next
# server runs them. Only the process holding cron-scheduler.lock runs workers, and claiming a run is one atomic UPDATE,
# so a run never starts twice. Sized for a phone or an old 4 GB tablet: WORKERS runs at a time, one Node script at a
# time, a single run when memory is low, and starts spaced apart so a burst (catching up after downtime) stays gentle.

class _State:
    def __init__(self):
        self.lock = threading.Lock()
        self.work = threading.Condition(self.lock)  # workers wait here for queued runs
        self.running = {}           # job id -> {"run": run id, "kind": kind}: runs this process is executing
        self.tests = threading.BoundedSemaphore(1)
        self.stop = threading.Event()
        self.wake = threading.Event()  # wakes the scheduler loop (a job was created or changed)
        self.thread = None
        self.workers = []
        self.lock_handle = None
        self.status = "stopped"     # stopped | waiting | running | disabled
        self.last_start = 0.0       # time.monotonic() of the latest run start, for spacing
        self.catch_up_after = 0.0   # epoch seconds: catch-up runs wait until then after the scheduler starts
        self.memory_wait = False    # a script is waiting for free memory
        self.catch_up = None        # the latest catch-up after downtime, for the page


_STATE = _State()


def _free_memory():
    try:
        import health
        return health._meminfo().get("MemAvailable")
    except Exception:
        return None


def _result(status, summary):
    return {"status": status, "summary": summary, "error": "", "output": "", "durationMs": None, "httpStatus": None}


def _script_need(config):
    """Free memory a script run needs: its heap limit plus Node's own baseline."""
    try:
        memory = int(json.loads(config or "{}").get("memoryMb", 64))
    except (TypeError, ValueError):
        memory = 64
    return memory * MIB + SCRIPT_HEADROOM_BYTES


def _insert_run(db, job_id, trigger, scheduled_for, status, summary="", error=""):
    now = _now()
    queued = status == "queued"
    cursor = db.execute(
        "INSERT INTO cron_runs(job_id,trigger,scheduled_for,queued_at,started_at,finished_at,status,attempts,summary,"
        "error) VALUES(?,?,?,?,?,?,?,?,?,?)",
        (job_id, trigger, scheduled_for, now, None if queued else now, None if status in ("queued", "running") else now,
         status, 1 if status == "running" else 0, summary, error))
    return cursor.lastrowid


def _close_run(db, run_id, summary):
    """Takes a run that has not started out of the queue (kept in the history as skipped)."""
    return db.execute("UPDATE cron_runs SET status='skipped', finished_at=?, summary=? WHERE id=? AND status='queued'",
                      (_now(), summary, run_id)).rowcount


def _interrupt(db, run_id, summary):
    """Marks a run that was going as interrupted and, unless the job skips missed runs, queues it to run again (once:
    a run that was itself a catch-up is not repeated, so a job that crashes YouNode cannot loop)."""
    row = db.execute("SELECT r.job_id, r.trigger, r.scheduled_for, j.catch_up, j.enabled, j.deleted_at FROM cron_runs r "
                     "JOIN cron_jobs j ON j.id=r.job_id WHERE r.id=? AND r.status IN ('queued','running')", (run_id,)).fetchone()
    if row is None:
        return False
    db.execute("UPDATE cron_runs SET status='interrupted', finished_at=?, summary=? WHERE id=?", (_now(), summary, run_id))
    again = row["catch_up"] != "skip" and row["trigger"] != "catch-up" and row["enabled"] and row["deleted_at"] is None
    if again and not db.execute("SELECT 1 FROM cron_runs WHERE job_id=? AND status='queued'", (row["job_id"],)).fetchone():
        _insert_run(db, row["job_id"], "catch-up", row["scheduled_for"], "queued", "Waiting in the queue: running again after a restart")
    return True


def _notify(state):
    with state.lock:
        state.work.notify_all()


def _dispatch(job_id, trigger, scheduled_for=None, backlog=False):
    """Adds a run to the queue and returns its id. A job has one run waiting or going at a time (`backlog` lets
    catch-up add several): a scheduled run that finds one is recorded as skipped, a catch-up is dropped (the run
    already there covers it) and a manual run raises Conflict. A full queue skips the run the same way."""
    reason = None
    with app_db.connection() as db:
        db.execute("BEGIN IMMEDIATE")  # check and insert as one step, across threads and processes
        try:
            pending = {row[0] for row in db.execute("SELECT status FROM cron_runs WHERE job_id=? AND status IN "
                                                     "('queued','running')", (job_id,))}
            waiting = db.execute("SELECT COUNT(*) FROM cron_runs WHERE status='queued'").fetchone()[0]
            if pending and not backlog:
                if trigger == "manual":
                    raise Conflict("This job is already running." if "running" in pending else "This job is already waiting in the queue.")
                if trigger == "catch-up":
                    db.rollback()
                    return None
                reason = ("Skipped: the previous run was still going." if "running" in pending
                          else "Skipped: the previous run was still waiting in the queue.")
            elif waiting >= MAX_QUEUE:
                if trigger == "manual":
                    raise Conflict(f"The queue is full ({MAX_QUEUE} runs waiting). Try again in a moment.")
                reason = f"Skipped: the queue was full ({MAX_QUEUE} runs waiting)."
            run_id = _insert_run(db, job_id, trigger, scheduled_for, "skipped" if reason else "queued",
                                 reason or "Waiting in the queue")
            db.commit()
        except BaseException:
            db.rollback()
            raise
    _HISTORY["value"] = None
    if reason:
        return None
    _notify(_STATE)
    return run_id


def _claim(state):
    """Marks the next queued run this process may start as running and returns it. Otherwise returns seconds to wait,
    or None when nothing here can start. Manual runs go first, then the oldest; a job never runs twice at once."""
    with state.lock:
        if state.stop.is_set():
            return None
        gap = state.last_start + START_GAP_SECONDS - time.monotonic()
        if gap > 0:
            return gap
        if len(state.running) >= WORKERS:
            return QUEUE_POLL_SECONDS
        free = _free_memory() if state.running else None
        if state.running and free is not None and free < LOW_MEMORY_BYTES:
            state.memory_wait = True  # low memory: finish what is going before starting more
            return QUEUE_POLL_SECONDS
        now = _now()
        scripts = sum(1 for item in state.running.values() if item["kind"] == "script")
        memory_wait = False
        try:
            with app_db.connection() as db:
                rows = db.execute("SELECT r.id, r.job_id, r.trigger, r.scheduled_for, r.queued_at, j.kind, j.enabled, "
                                  "j.deleted_at, j.config FROM cron_runs r JOIN cron_jobs j ON j.id=r.job_id "
                                  "WHERE r.status='queued' ORDER BY r.trigger='manual' DESC, r.id LIMIT 100").fetchall()
                for row in rows:
                    if row["job_id"] in state.running:
                        continue
                    if row["trigger"] == "catch-up" and now < state.catch_up_after:
                        continue
                    if row["deleted_at"] is not None or (not row["enabled"] and row["trigger"] != "manual"):
                        _close_run(db, row["id"], "Skipped: the job was deleted." if row["deleted_at"] is not None
                                   else "Skipped: the job was paused.")
                        db.commit()
                        continue
                    if row["kind"] == "script":
                        if scripts >= MAX_SCRIPTS:
                            continue
                        free = _free_memory() if free is None else free
                        if free is not None and free < _script_need(row["config"]):
                            if now - (row["queued_at"] or now) > MEMORY_WAIT_SECONDS:
                                _close_run(db, row["id"], f"Skipped: not enough free memory for {MEMORY_WAIT_SECONDS // 60} minutes.")
                                db.commit()
                            else:
                                memory_wait = True
                            continue
                    claimed = db.execute("UPDATE cron_runs SET status='running', started_at=?, attempts=1, summary='Running' "
                                         "WHERE id=? AND status='queued'", (now, row["id"])).rowcount
                    db.commit()
                    if claimed:
                        state.running[row["job_id"]] = {"run": row["id"], "kind": row["kind"]}
                        state.last_start = time.monotonic()
                        state.memory_wait = memory_wait
                        return {key: row[key] for key in ("id", "job_id", "trigger", "scheduled_for")}
        finally:
            state.memory_wait = memory_wait
        return QUEUE_POLL_SECONDS if memory_wait else None


def _worker(state):
    while not state.stop.is_set():
        try:
            claim = _claim(state)
        except Exception as exc:  # the database may be busy: try again shortly
            print(f"[WARN] Cron queue failed: {type(exc).__name__}", flush=True)
            claim = 5
        if isinstance(claim, dict):
            _execute(state, claim)
            continue
        with state.lock:
            if not state.stop.is_set():
                state.work.wait(QUEUE_POLL_SECONDS if claim is None else min(claim, QUEUE_POLL_SECONDS))


def _attempt(job, trigger, scheduled_for, attempt):
    config = job["config"]
    if job["kind"] == "script":
        with app_db.connection() as db:
            row = db.execute("SELECT last_result FROM cron_jobs WHERE id=?", (job["id"],)).fetchone()
        try:
            previous = json.loads(row["last_result"]) if row and row["last_result"] else None
        except ValueError:
            previous = None
        context = {"job": {"id": job["id"], "name": job["name"]}, "trigger": trigger, "attempt": attempt,
                   "scheduledFor": _iso(scheduled_for), "previous": previous}
        return cron_runners.run_script(config, context, job["timezone"])
    return cron_runners.run_http(config, health=job["kind"] == "health")


def run_attempts(job, trigger, scheduled_for, stop):
    """All attempts of one run (retries included, `stop` ends the wait between them) -> (result, attempts)."""
    result, attempts = None, 0
    for attempt in range(1, job["retries"] + 2):
        attempts = attempt
        result = _attempt(job, trigger, scheduled_for, attempt)
        if result["status"] == "success" or attempt > job["retries"] or stop.wait(job["retryDelay"]):
            break
    return result, attempts


def _execute(state, claim):
    job_id, run_id = claim["job_id"], claim["id"]
    try:
        with app_db.connection() as db:
            try:
                job = _job_with_secrets(db, job_id)
            except NotFound:
                job = None
        if job is None:
            _finish(run_id, _result("skipped", "Skipped: the job was deleted."), 0)
            return
        result, attempts = run_attempts(job, claim["trigger"], claim["scheduled_for"], state.stop)
        if _finish(run_id, result, attempts):  # False: stop() already marked it interrupted
            _after_run(job, run_id, result, claim["trigger"])
    except Exception as exc:  # a bug must not leave the run "running" forever
        print(f"[WARN] Cron run failed: {type(exc).__name__}", flush=True)
        _finish(run_id, {**_result("failed", "The run failed inside YouNode."), "error": type(exc).__name__}, 0)
    finally:
        with state.lock:
            if state.running.get(job_id, {}).get("run") == run_id:
                del state.running[job_id]
            state.work.notify_all()


def _finish(run_id, result, attempts):
    with app_db.connection() as db:
        changed = db.execute(
            "UPDATE cron_runs SET status=?, finished_at=?, attempts=?, duration_ms=?, http_status=?, summary=?, output=?, "
            "error=? WHERE id=? AND status IN ('queued','running')",
            (result["status"], _now(), attempts, result.get("durationMs"), result.get("httpStatus"),
             str(result.get("summary", ""))[:500], result.get("output", ""), str(result.get("error", ""))[:2000], run_id)).rowcount
    _HISTORY["value"] = None
    return bool(changed)


def _after_run(job, run_id, result, trigger):
    """Failure counters, health state, auto-pause and alerts. Skipped runs change none of them."""
    status = result["status"]
    server_logs.record("cron.run", None, action=job["kind"], outcome=status, task=trigger,
                       duration_ms=result.get("durationMs"), http_status=result.get("httpStatus"))
    if status not in ("success",) + FAILED:
        return
    now = _now()
    alert, paused = None, False
    with app_db.connection() as db:
        row = db.execute("SELECT * FROM cron_jobs WHERE id=?", (job["id"],)).fetchone()
        if row is None:
            return
        failures = 0 if status == "success" else row["consecutive_failures"] + 1
        health_state = row["health_state"]
        if job["kind"] == "health":
            health_state = "up" if status == "success" else "down"
        changed_at = now if health_state != row["health_state"] else row["state_changed_at"]
        alerted = row["alerted"]
        if status == "success" and alerted:
            alert, alerted = "recovery", 0
        elif status != "success" and row["alert"] and failures >= row["alert_after"] and not alerted:
            alert, alerted = "failure", 1
        enabled, next_run, reason = row["enabled"], row["next_run_at"], row["paused_reason"]
        if status != "success" and row["pause_after"] and failures >= row["pause_after"] and enabled:
            enabled, next_run, paused = 0, None, True
            reason = f"Paused after {failures} failures in a row."
        last_result = result.get("value", row["last_result"]) if status == "success" else row["last_result"]
        db.execute("UPDATE cron_jobs SET last_run_at=?, last_status=?, consecutive_failures=?, health_state=?, "
                   "state_changed_at=?, alerted=?, enabled=?, next_run_at=?, paused_reason=?, last_result=? WHERE id=?",
                   (now, status, failures, health_state, changed_at, alerted, enabled, next_run, reason,
                    last_result or "", job["id"]))
    if alert:
        _send_alert({**job, "failures": failures}, run_id, result, alert, paused)


def run_now(job_id):
    job_id = _job_id(job_id)
    with app_db.connection() as db:
        _row(db, job_id)
    if _STATE.status == "disabled":
        raise Conflict("Scheduling is turned off on this server (MYFOREVER_CRON=0).")
    if _STATE.status == "stopped":
        raise Conflict("The cron scheduler is not running. Restart YouNode and try again.")
    return {"runId": _dispatch(job_id, "manual")}


def cancel_run(run_id):
    """Takes a waiting run out of the queue. It stays in the history as skipped."""
    run_id = _run_id(run_id)
    with app_db.connection() as db:
        row = db.execute("SELECT status FROM cron_runs WHERE id=?", (run_id,)).fetchone()
        if row is None:
            raise NotFound("Run not found")
        if row["status"] == "running":
            raise Conflict("This run has already started.")
        if not _close_run(db, run_id, "Removed from the queue."):
            raise Conflict("This run is not waiting in the queue.")
    _HISTORY["value"] = None
    return get_run(run_id)


def test_run(data):
    """Runs a draft once and returns the result; nothing is stored. Retries are not used. One test at a time."""
    existing = None
    if isinstance(data, dict) and data.get("id") is not None:
        with app_db.connection() as db:
            existing = _job_with_secrets(db, _job_id(data["id"]))
    fields = normalize(data, existing)
    if fields["kind"] == "script":
        free, need = _free_memory(), _script_need(json.dumps(fields["config"]))
        if free is not None and free < need:
            raise Conflict(f"Only {free // MIB} MB of memory is free and a script needs about {need // MIB} MB. "
                           "Try again when the device is less busy.")
    if not _STATE.tests.acquire(timeout=5):
        raise Conflict("Another test run is going. Try again in a moment.")
    try:
        job = {"id": existing["id"] if existing else 0, "name": fields["name"], "kind": fields["kind"],
               "config": fields["config"], "timezone": fields["timezone"], "retries": 0, "retryDelay": 5}
        result = _attempt(job, "test", None, 1)
    finally:
        _STATE.tests.release()
    result.pop("value", None)
    return result


def queue_info(limit=50):
    """What is running and waiting, in the order the workers will take it."""
    with app_db.connection() as db:
        rows = db.execute("SELECT r.id, r.job_id, r.trigger, r.status, r.queued_at, r.started_at, r.scheduled_for, j.name, "
                          "j.kind FROM cron_runs r JOIN cron_jobs j ON j.id=r.job_id WHERE r.status IN ('queued','running') "
                          "ORDER BY r.status='running' DESC, r.trigger='manual' DESC, r.id").fetchall()

    def item(row, position=None):
        return {"runId": row["id"], "jobId": row["job_id"], "name": row["name"], "kind": row["kind"],
                "trigger": row["trigger"], "queuedAt": _iso(row["queued_at"]), "startedAt": _iso(row["started_at"]),
                "scheduledFor": _iso(row["scheduled_for"]), "position": position}

    running = [item(row) for row in rows if row["status"] == "running"]
    waiting = [row for row in rows if row["status"] == "queued"]
    now = _now()
    return {"running": running, "queued": [item(row, index + 1) for index, row in enumerate(waiting[:limit])],
            "queuedCount": len(waiting), "waitingForMemory": _STATE.memory_wait,
            "catchUpAfter": _iso(_STATE.catch_up_after) if _STATE.catch_up_after > now else None}


# ---- Scheduler ------------------------------------------------------------------------------------------------------

def _record_missed(db, row, now):
    """Records the runs a job missed (one history entry) -> (count, the run times to catch up, oldest first)."""
    zone = cron_schedule.get_zone(row["timezone"])
    schedule = cron_schedule.parse(row["schedule"])
    first = row["next_run_at"]
    mode = row["catch_up"]
    keep = CATCH_UP_LIMIT if mode == "all" else 1
    cap = 10000 if mode == "all" else 1000
    later, times = cron_schedule.missed_times(schedule, zone, datetime.fromtimestamp(first, timezone.utc),
                                              datetime.fromtimestamp(now, timezone.utc), keep=keep, cap=cap)
    count = 1 + later
    times = ([first] + [moment.timestamp() for moment in times])[-keep:]
    total = f"{count}{'+' if later >= cap else ''} run{'s' if count != 1 else ''}"
    if mode == "once":
        plan = ": running it once now."
    elif mode == "all":
        plan = f": running the latest {len(times)} now." if count > len(times) else (": running them now." if count > 1 else ": running it now.")
    else:
        plan = "."
    _insert_run(db, row["id"], "missed", first, "skipped", f"Missed {total} while YouNode was not running{plan}")
    return count, times


def _tick():
    """Queues every due run once. A run found more than GRACE_SECONDS late was missed (YouNode was down or the device
    slept): it is recorded, and caught up as the job asks. Returns seconds until the next run is due (capped)."""
    state = _STATE
    now = _now()
    starts, missed_jobs, missed_runs = [], 0, 0
    with app_db.connection() as db:
        rows = db.execute("SELECT * FROM cron_jobs WHERE deleted_at IS NULL AND enabled=1 AND next_run_at IS NOT NULL "
                          "AND next_run_at<=?", (now,)).fetchall()
        for row in rows:
            try:
                upcoming = _next_run(row["schedule"], row["timezone"], max(now, row["next_run_at"]))
            except cron_schedule.CronError:
                # The device lost the timezone (tz data removed): pause with a reason instead of failing silently.
                db.execute("UPDATE cron_jobs SET enabled=0, next_run_at=NULL, paused_reason=? WHERE id=?",
                           (f"Paused: the timezone {row['timezone']} is no longer available.", row["id"]))
                db.commit()
                continue
            claimed = db.execute("UPDATE cron_jobs SET next_run_at=? WHERE id=? AND next_run_at=? AND enabled=1",
                                 (upcoming, row["id"], row["next_run_at"])).rowcount
            db.commit()
            if not claimed:
                continue
            if now - row["next_run_at"] > GRACE_SECONDS:
                count, times = _record_missed(db, row, now)
                db.commit()
                missed_jobs, missed_runs = missed_jobs + 1, missed_runs + count
                if row["catch_up"] == "once":
                    starts.append((row["id"], "catch-up", times[-1], False))
                elif row["catch_up"] == "all":
                    starts.extend((row["id"], "catch-up", moment, True) for moment in times)
            else:
                starts.append((row["id"], "schedule", row["next_run_at"], False))
        soonest = db.execute("SELECT MIN(next_run_at) FROM cron_jobs WHERE deleted_at IS NULL AND enabled=1").fetchone()[0]
    queued = sum(1 for job_id, trigger, at, backlog in starts if _dispatch(job_id, trigger, at, backlog) and trigger == "catch-up")
    if missed_jobs:
        state.catch_up = {"at": _iso(now), "jobs": missed_jobs, "missed": missed_runs, "queued": queued,
                          "startsAt": _iso(max(now, state.catch_up_after))}
        print(f"Cron: {missed_jobs} job(s) missed runs while YouNode was not running; {queued} catch-up run(s) queued.", flush=True)
    if soonest is None:
        return IDLE_WAIT_SECONDS
    return max(0.2, min(IDLE_WAIT_SECONDS, soonest - _now() + 0.05))


def _recover(state):
    """After taking the scheduler lock: a run left "running" by a server that stopped without finishing it is marked
    interrupted and queued again (see _interrupt). Queued runs are kept and run here, except scheduled runs that waited
    longer than STALE_QUEUE_SECONDS (the missed-run check covers that time)."""
    now = _now()
    with state.lock:
        mine = {item["run"] for item in state.running.values()}
    with app_db.connection() as db:
        rows = db.execute("SELECT id, status, trigger, queued_at FROM cron_runs WHERE status IN ('queued','running')").fetchall()
        for row in rows:
            if row["id"] in mine:
                continue
            if row["status"] == "running":
                _interrupt(db, row["id"], "Interrupted: YouNode stopped before this run finished.")
            elif row["trigger"] == "schedule" and now - (row["queued_at"] or now) > STALE_QUEUE_SECONDS:
                _close_run(db, row["id"], "Skipped: it waited in the queue while YouNode was not running.")
        db.commit()


def _acquire_lock(state):
    """Blocks until this process may schedule (the previous server released the cron lock)."""
    try:
        import fcntl
        import handover
    except ImportError:
        return True
    try:
        directory = handover.state_dir()
        directory.mkdir(parents=True, exist_ok=True, mode=0o700)
        handle = open(directory / "cron-scheduler.lock", "a+")
    except OSError:
        return True
    while not state.stop.is_set():
        try:
            fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            state.lock_handle = handle
            return True
        except OSError:
            state.status = "waiting"
            state.stop.wait(1)
    handle.close()
    return False


def _loop(state):
    if not _acquire_lock(state):
        return
    state.status = "running"
    state.catch_up_after = _now() + STARTUP_DELAY_SECONDS  # let YouNode finish starting before catching up
    print(f"Cron scheduler started ({WORKERS} worker(s)).", flush=True)
    try:
        _recover(state)
    except Exception as exc:
        print(f"[WARN] Cron recovery failed: {type(exc).__name__}", flush=True)
    state.workers = [threading.Thread(target=_worker, args=(state,), name=f"cron-worker-{index + 1}", daemon=True)
                     for index in range(WORKERS)]
    for worker in state.workers:
        worker.start()
    while not state.stop.is_set():
        try:
            wait = _tick()
        except Exception as exc:  # the database may be busy or briefly unavailable: try again shortly
            print(f"[WARN] Cron scheduler tick failed: {type(exc).__name__}", flush=True)
            wait = 5
        state.wake.wait(wait)
        state.wake.clear()


def start():
    """Starts the scheduler thread (server.py main). MYFOREVER_CRON=0 turns scheduling off."""
    state = _STATE
    if os.environ.get("MYFOREVER_CRON", "1") == "0":
        state.status = "disabled"
        return False
    if state.thread and state.thread.is_alive():
        return True
    state.stop.clear()
    state.status = "waiting"
    state.thread = threading.Thread(target=_loop, args=(state,), name="cron-scheduler", daemon=True)
    state.thread.start()
    return True


def stop(wait_seconds=STOP_WAIT_SECONDS):
    """Stops scheduling and the workers, waits a little for runs in progress, ends scripts still running (their runs
    are marked interrupted and queued again) and releases the lock so the next server can take over. Runs still
    waiting stay queued for the next server. Returns how many runs were interrupted."""
    state = _STATE
    state.stop.set()
    state.wake.set()
    _notify(state)
    deadline = time.monotonic() + wait_seconds
    while time.monotonic() < deadline:
        with state.lock:
            if not state.running:
                break
        time.sleep(0.2)
    cron_runners.stop_scripts()
    with state.lock:
        left = [item["run"] for item in state.running.values()]
    if left:
        with app_db.connection() as db:
            for run_id in left:
                _interrupt(db, run_id, "Interrupted: YouNode restarted during this run.")
            db.commit()
    # Idle workers and the scheduler loop exit within a poll; a worker still in an HTTP request finishes on its own
    # (its run is already marked interrupted, so the late result is not recorded).
    for thread in [*state.workers, state.thread]:
        if thread is not None and thread is not threading.current_thread():
            thread.join(max(0.0, min(2.0, deadline - time.monotonic() + 1.0)))
    if state.lock_handle is not None:
        try:
            state.lock_handle.close()
        except OSError:
            pass
        state.lock_handle = None
    state.status = "stopped"
    return len(left)


def overview(refresh_node=False):
    return {
        "jobs": list_jobs(), "deletedCount": _deleted_count(), "scheduler": _STATE.status,
        "node": {key: value for key, value in cron_runners.node_info(refresh_node).items() if key != "path"},
        "alerts": alerts_public(), "history": history_size(), "serverTimezone": cron_schedule.server_timezone(),
        "queue": queue_info(), "catchUp": _STATE.catch_up,
        "limits": {"jobs": MAX_JOBS, "workers": WORKERS, "scripts": MAX_SCRIPTS, "queue": MAX_QUEUE,
                   "catchUpRuns": CATCH_UP_LIMIT, "startupDelaySeconds": STARTUP_DELAY_SECONDS,
                   "graceSeconds": GRACE_SECONDS, "codeBytes": MAX_CODE, "bodyBytes": MAX_BODY, "headers": MAX_HEADERS},
        "defaultScript": DEFAULT_SCRIPT,
    }


def summary():
    """Small status for Home (polled every 20 s): two queries, no run history."""
    with app_db.connection() as db:
        rows = db.execute("SELECT id,name,enabled,next_run_at,consecutive_failures,last_status,paused_reason FROM cron_jobs "
                          "WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE").fetchall()
        active = dict(db.execute("SELECT status, COUNT(*) FROM cron_runs WHERE status IN ('queued','running') GROUP BY status").fetchall())
    failing = [row["name"] for row in rows if row["consecutive_failures"] and row["last_status"] in FAILED]
    upcoming = [row for row in rows if row["enabled"] and row["next_run_at"] is not None]
    soonest = min(upcoming, key=lambda row: row["next_run_at"]) if upcoming else None
    return {"jobs": len(rows), "enabled": len(upcoming), "failing": len(failing), "failingNames": failing[:3],
            "autoPaused": sum(1 for row in rows if not row["enabled"] and row["paused_reason"]),
            "running": active.get("running", 0), "queued": active.get("queued", 0),
            "nextRun": {"id": soonest["id"], "name": soonest["name"], "at": _iso(soonest["next_run_at"])} if soonest else None,
            "scheduler": _STATE.status}


def _deleted_count():
    with app_db.connection() as db:
        return db.execute("SELECT COUNT(*) FROM cron_jobs WHERE deleted_at IS NOT NULL").fetchone()[0]


# ---- HTTP API (called from server.py) -------------------------------------------------------------------------------

JOB_ROUTE = re.compile(r"/api/cron/jobs/([0-9]{1,18})")
JOB_ACTION_ROUTE = re.compile(r"/api/cron/jobs/([0-9]{1,18})/(run|pause|resume|restore|runs)")
RUN_ROUTE = re.compile(r"/api/cron/runs/([0-9]{1,18})")
RUN_CANCEL_ROUTE = re.compile(r"/api/cron/runs/([0-9]{1,18})/cancel")


def is_route(path):
    return path == "/api/cron" or path.startswith("/api/cron/")


def api(method, path, query, data=None):
    """(status, body) for a /api/cron request. Auth and same-origin checks have already passed in server.py."""
    def value(key, default=""):
        from urllib.parse import parse_qs
        return parse_qs(query or "").get(key, [default])[0]

    try:
        job = JOB_ROUTE.fullmatch(path)
        action = JOB_ACTION_ROUTE.fullmatch(path)
        run = RUN_ROUTE.fullmatch(path)
        if method == "GET":
            if path == "/api/cron":
                return 200, overview(value("refreshNode") == "1")
            if path == "/api/cron/summary":
                return 200, summary()
            if path == "/api/cron/queue":
                return 200, queue_info()
            if path == "/api/cron/deleted":
                return 200, {"jobs": list_jobs(deleted=True)}
            if path == "/api/cron/timezones":
                return 200, {"timezones": cron_schedule.available_timezones(), "server": cron_schedule.server_timezone()}
            if path == "/api/cron/preview":
                return 200, preview(value("schedule"), value("timezone", "UTC"), value("count", "5"))
            if job:
                return 200, get_job(job.group(1))
            if action and action.group(2) == "runs":
                return 200, list_runs(action.group(1), value("before") or None, value("limit", "50"), value("status") or None)
            if run:
                return 200, get_run(run.group(1))
        elif method == "POST":
            if path == "/api/cron/jobs":
                return 201, create_job(data)
            if path == "/api/cron/test":
                return 200, test_run(data)
            if path == "/api/cron/alerts/test":
                return 200, test_alert()
            cancel = RUN_CANCEL_ROUTE.fullmatch(path)
            if cancel:
                return 200, cancel_run(cancel.group(1))
            if action and action.group(2) == "run":
                return 202, run_now(action.group(1))
            if action and action.group(2) in ("pause", "resume", "restore"):
                return 200, set_state(action.group(1), action.group(2))
        elif method == "PUT":
            if job:
                return 200, update_job(job.group(1), data)
            if path == "/api/cron/alerts":
                return 200, save_alerts(data)
        elif method == "DELETE" and job:
            set_state(job.group(1), "delete")
            return 200, {"deleted": True, "historyKept": True}
        return 404, {"error": "Not found"}
    except NotFound as exc:
        return 404, {"error": str(exc)}
    except Conflict as exc:
        return 409, {"error": str(exc)}
    except ValueError as exc:  # CronError is a ValueError
        return 400, {"error": str(exc)}
