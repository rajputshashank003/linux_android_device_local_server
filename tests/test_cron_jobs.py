"""Cron Jobs: schedules, runners (HTTP, health, JavaScript sandbox), the scheduler, history, alerts and routes."""
import base64
import contextlib
import json
import os
import shutil
import socket
import sqlite3
import tempfile
import threading
import time
import unittest
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import app_db
import cron_jobs
import cron_runners
import cron_schedule
from server import FileHandler


def utc(*args):
    return datetime(*args, tzinfo=timezone.utc)


class ScheduleTests(unittest.TestCase):
    def test_parses_lists_ranges_steps_names_and_macros(self):
        schedule = cron_schedule.parse("*/15 9-17 * jan,jul mon-fri")
        self.assertEqual(sorted(schedule.minutes), [0, 15, 30, 45])
        self.assertEqual(sorted(schedule.hours), list(range(9, 18)))
        self.assertEqual(sorted(schedule.months), [1, 7])
        self.assertEqual(sorted(schedule.weekdays), [1, 2, 3, 4, 5])
        self.assertEqual(cron_schedule.parse("@daily").expression, "@daily")
        self.assertEqual(sorted(cron_schedule.parse("0 0 * * 7").weekdays), [0])  # 7 is Sunday too
        self.assertEqual(sorted(cron_schedule.parse("5/20 * * * *").minutes), [5, 25, 45])

    def test_rejects_invalid_expressions_with_a_reason(self):
        for bad, reason in (("", "Enter"), ("* * *", "five fields"), ("60 * * * *", "between 0 and 59"),
                            ("*/0 * * * *", "step"), ("5-1 * * * *", "backwards"), ("@reboot", "not supported"),
                            ("@often", "Unknown shortcut"), ("1,,2 * * * *", "empty"), ("x * * * *", "not a valid"),
                            ("* " * 70, "at most")):
            with self.assertRaises(cron_schedule.CronError) as caught:
                cron_schedule.parse(bad)
            self.assertIn(reason, str(caught.exception), bad)

    def test_describes_common_schedules_in_plain_english(self):
        cases = {
            "* * * * *": "Every minute", "*/15 * * * *": "Every 15 minutes", "0 * * * *": "Every hour",
            "30 * * * *": "Every hour at :30", "0 */2 * * *": "Every 2 hours", "0 9 * * *": "At 09:00 every day",
            "0 9 * * 1-5": "At 09:00 on weekdays", "0 0 * * 6,0": "At 00:00 on weekends",
            "30 8 * * 1,3,5": "At 08:30 on Monday, Wednesday and Friday",
            "*/10 9-17 * * 1-5": "Every 10 minutes from 09:00 to 17:59 on weekdays",
            "0 0 1,15 * *": "At 00:00 on days 1 and 15 of the month", "0 12 */2 * *": "At 12:00 on every 2nd day of the month",
            "0 0 13 * 5": "At 00:00 on day 13 of the month or on Friday", "0 0 * 3-5 *": "At 00:00 every day in March to May",
            "@weekly": "At 00:00 on Sunday",
        }
        for expression, text in cases.items():
            self.assertEqual(cron_schedule.describe(expression), text, expression)

    def test_next_times_in_a_timezone(self):
        zone = cron_schedule.get_zone("Asia/Kolkata")
        times = cron_schedule.next_times("0 9 * * 1-5", zone, utc(2027, 1, 1, 12), 3)  # Friday evening in India
        self.assertEqual([t.astimezone(zone).strftime("%a %H:%M") for t in times], ["Mon 09:00", "Tue 09:00", "Wed 09:00"])
        self.assertTrue(all(t.tzinfo is timezone.utc for t in times))

    def test_daylight_saving_gap_is_skipped_and_repeated_hour_runs_once(self):
        london = cron_schedule.get_zone("Europe/London")
        spring = cron_schedule.next_times("30 1 * * *", london, utc(2026, 3, 28, 12), 2)
        self.assertEqual([t.astimezone(london).date().isoformat() for t in spring], ["2026-03-30", "2026-03-31"])
        autumn = cron_schedule.next_times("30 1 * * *", london, utc(2026, 10, 24, 12), 2)
        self.assertEqual([t.astimezone(london).isoformat() for t in autumn],
                         ["2026-10-25T01:30:00+01:00", "2026-10-26T01:30:00+00:00"])

    def test_vixie_day_rules_leap_days_and_impossible_dates(self):
        # Both day fields restricted: either matches (the 13th, or any Friday).
        days = cron_schedule.next_times("0 0 13 * 5", timezone.utc, utc(2026, 12, 31), 4)
        self.assertEqual([t.day for t in days], [1, 8, 13, 15])  # 1 Jan 2027 is a Friday
        # "*/2" in the day field still counts as unrestricted for the OR rule: weekdays only.
        both = cron_schedule.next_times("0 0 */2 * 1", timezone.utc, utc(2027, 1, 1), 2)
        self.assertTrue(all(t.weekday() == 0 and t.day % 2 == 1 for t in both))
        self.assertEqual(cron_schedule.next_times("0 0 29 2 *", timezone.utc, utc(2026, 1, 1))[0], utc(2028, 2, 29))
        self.assertEqual(cron_schedule.next_times("0 0 30 2 *", timezone.utc, utc(2026, 1, 1)), [])

    def test_missed_count(self):
        schedule = cron_schedule.parse("*/5 * * * *")
        self.assertEqual(cron_schedule.missed_count(schedule, timezone.utc, utc(2027, 1, 1), utc(2027, 1, 1, 1)), 12)
        self.assertEqual(cron_schedule.missed_count(schedule, timezone.utc, utc(2027, 1, 1), utc(2027, 2, 1), cap=50), 50)
        count, latest = cron_schedule.missed_times(schedule, timezone.utc, utc(2027, 1, 1), utc(2027, 1, 1, 1), keep=3)
        self.assertEqual((count, latest), (12, [utc(2027, 1, 1, 0, 50), utc(2027, 1, 1, 0, 55), utc(2027, 1, 1, 1)]))

    def test_timezones(self):
        self.assertIs(cron_schedule.get_zone("UTC"), timezone.utc)
        for bad in ("../../etc/passwd", "Not/AZone", "x" * 80, 5):
            with self.assertRaises(cron_schedule.CronError):
                cron_schedule.get_zone(bad)
        self.assertIn("UTC", cron_schedule.available_timezones())
        self.assertTrue(cron_schedule.server_timezone())


class _Target(BaseHTTPRequestHandler):
    """Local test target: /ok, /fail, /slow, /redirect-away, /echo-auth."""
    seen = []

    def do_GET(self):
        _Target.seen.append((self.path, self.headers.get("Authorization")))
        if self.path == "/slow":
            time.sleep(2)
        if self.path.startswith("/redirect-away"):
            self.send_response(302)
            self.send_header("Location", f"http://localhost:{self.server.server_port}/echo-auth")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        status = 500 if self.path == "/fail" else 200
        body = json.dumps({"status": "healthy" if status == 200 else "broken"}).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    do_HEAD = do_GET

    def log_message(self, *args):
        pass


class TargetMixin:
    def start_target(self):
        self.target = ThreadingHTTPServer(("127.0.0.1", 0), _Target)
        threading.Thread(target=self.target.serve_forever, daemon=True).start()
        self.addCleanup(self.target.server_close)
        self.addCleanup(self.target.shutdown)
        _Target.seen = []
        return f"http://127.0.0.1:{self.target.server_port}"


class RunnerTests(TargetMixin, unittest.TestCase):
    def test_url_policy(self):
        for bad, reason in (("ftp://x", "http://"), ("http://user:pw@host/", "Authorization header"),
                            ("http://169.254.169.254/latest", "blocked"), ("http://[fe80::1]/", "blocked"),
                            ("http://0.0.0.0/", "blocked"), ("", "Enter"), ("http://exa mple.com", "spaces")):
            with self.assertRaises(ValueError) as caught:
                cron_runners.check_url(bad)
            self.assertIn(reason, str(caught.exception), bad)
        for good in ("http://127.0.0.1:8000/api/health/live", "http://192.168.1.5/", "https://example.com/x?y=1"):
            cron_runners.check_url(good)

    def test_blocked_address_is_checked_on_the_connected_socket(self):
        class FakeSocket:
            closed = False
            def getpeername(self): return ("169.254.169.254", 80)
            def close(self): FakeSocket.closed = True
        with patch.object(socket, "create_connection", lambda *a, **k: FakeSocket()):
            result = cron_runners.run_http({"url": "http://rebinding.example/", "timeout": 5})
        self.assertEqual(result["status"], "failed")
        self.assertIn("blocked", result["summary"])
        self.assertTrue(FakeSocket.closed)

    def test_status_specs(self):
        self.assertEqual(cron_runners._status_ranges("2xx"), [(200, 299)])
        self.assertEqual(cron_runners._status_ranges("200, 204,3xx"), [(200, 200), (204, 204), (300, 399)])
        self.assertEqual(cron_runners._status_ranges("200-302"), [(200, 302)])
        for bad in ("abc", "600", "300-200", "2xx;"):
            with self.assertRaises(ValueError):
                cron_runners._status_ranges(bad)

    def test_http_success_keyword_status_and_body_excerpt(self):
        base = self.start_target()
        ok = cron_runners.run_http({"url": base + "/ok", "keyword": "HEALTHY"})
        self.assertEqual((ok["status"], ok["httpStatus"]), ("success", 200))
        self.assertIn('"healthy"', ok["output"])
        self.assertEqual(cron_runners.run_http({"url": base + "/ok", "keyword": "HEALTHY", "caseSensitive": True})["status"], "failed")
        absent = cron_runners.run_http({"url": base + "/ok", "keyword": "healthy", "keywordMode": "absent"})
        self.assertIn("contains", absent["summary"])
        failed = cron_runners.run_http({"url": base + "/fail"})
        self.assertEqual(failed["status"], "failed")
        self.assertIn("Status 500", failed["summary"])
        self.assertEqual(cron_runners.run_http({"url": base + "/fail", "expectStatus": "5xx"})["status"], "success")

    def test_health_check_keeps_no_body_when_it_passes_and_flags_slow_responses(self):
        base = self.start_target()
        passed = cron_runners.run_http({"url": base + "/ok"}, health=True)
        self.assertEqual((passed["status"], passed["output"]), ("success", ""))
        slow = cron_runners.run_http({"url": base + "/slow", "maxMs": 500}, health=True)
        self.assertEqual(slow["status"], "failed")
        self.assertIn("Slow", slow["summary"])

    def test_timeout_and_refused_connection(self):
        base = self.start_target()
        self.assertEqual(cron_runners.run_http({"url": base + "/slow", "timeout": 1})["status"], "timeout")
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]
        refused = cron_runners.run_http({"url": f"http://127.0.0.1:{port}/", "timeout": 2})
        self.assertIn("refused", refused["summary"])

    def test_redirects_are_followed_without_credentials_to_another_host(self):
        base = self.start_target()
        result = cron_runners.run_http({"url": base + "/redirect-away", "headers": [{"name": "Authorization", "value": "Bearer x"}]})
        self.assertEqual(result["status"], "success")
        self.assertIn("1 redirect", result["summary"])
        self.assertEqual(_Target.seen, [("/redirect-away", "Bearer x"), ("/echo-auth", None)])

    def test_alert_formats(self):
        sent = []
        with patch.object(cron_runners, "request", lambda url, method, headers, body, **kw: sent.append((dict(headers), body)) or {"status": 204}):
            self.assertEqual(cron_runners.send_alert("https://hooks.example/x", "json", "Title", "Body", {"event": "e"}), (True, "Sent (HTTP 204)."))
            cron_runners.send_alert("https://ntfy.sh/topic", "text", "Title", "Body", {})
        payload = json.loads(sent[0][1])
        self.assertEqual((payload["text"], payload["event"]), ("Title\nBody", "e"))
        self.assertIn("Title", payload["content"])
        self.assertEqual((sent[1][0]["Title"], sent[1][1]), ("Title", "Body"))


@unittest.skipUnless(shutil.which("node") and cron_runners.node_info()["available"], "Node.js with a permission model is needed")
class ScriptSandboxTests(unittest.TestCase):
    def run_code(self, code, timeout=5, **context):
        return cron_runners.run_script({"code": code, "timeout": timeout, "memoryMb": 32}, context, "Asia/Kolkata")

    def test_returns_value_and_captures_console(self):
        result = self.run_code("console.log('hello', {a: 1}); console.error('careful'); return {n: ctx.previous.n + 1}", previous={"n": 1})
        self.assertEqual(result["status"], "success")
        self.assertEqual(json.loads(result["value"]), {"n": 2})
        self.assertIn("LOG   hello { a: 1 }", result["output"])
        self.assertIn("ERROR careful", result["output"])

    def test_errors_syntax_and_timeouts(self):
        thrown = self.run_code("function f() { throw new TypeError('bad thing') }\nf()")
        self.assertEqual((thrown["status"], thrown["summary"]), ("failed", "bad thing"))
        self.assertIn("job.js:1", thrown["output"])
        self.assertNotIn("[eval]", thrown["output"])
        self.assertIn("Syntax error", self.run_code("return {")["summary"])
        started = time.monotonic()
        self.assertEqual(self.run_code("while (true) {}", timeout=1)["status"], "timeout")
        self.assertLess(time.monotonic() - started, 8)

    def test_sandbox_blocks_files_processes_eval_and_metadata(self):
        self.assertEqual(json.loads(self.run_code("return typeof require + ' ' + typeof process")["value"]), "undefined undefined")
        escaped = self.run_code("const p = fetch.constructor.constructor('return process')();"
                                "try { p.binding('fs'); return 'open' } catch (e) { return 'blocked' }")
        self.assertEqual(json.loads(escaped["value"]), "blocked")
        self.assertIn("Code generation", self.run_code("return eval('1 + 1')")["summary"])
        self.assertIn("blocked", self.run_code("await fetch('http://169.254.169.254/latest/meta-data')")["summary"])

    def test_memory_limit_and_output_caps(self):
        self.assertIn("memory", self.run_code("const a = []; while (true) a.push(new Array(1e6).fill(1))")["summary"])
        noisy = self.run_code("for (let i = 0; i < 5000; i++) console.log('x'.repeat(100)); return 1")
        self.assertEqual(noisy["status"], "success")
        self.assertIn("log limit", noisy["output"])
        self.assertLess(len(noisy["output"]), cron_runners.MAX_SCRIPT_OUTPUT * 3)

    def test_environment_is_clean(self):
        with patch.dict(os.environ, {"TERMUX_SERVER_PASSWORD": "secret", "OPENROUTER_API_KEY": "sk-secret"}):
            result = self.run_code("const p = fetch.constructor.constructor('return process')(); return Object.keys(p.env).sort()")
        keys = json.loads(result["value"])
        self.assertNotIn("TERMUX_SERVER_PASSWORD", keys)
        self.assertNotIn("OPENROUTER_API_KEY", keys)
        self.assertIn("TZ", keys)


class SchedulerMixin:
    def start_scheduler(self, workers=2):
        """A fresh scheduler with this test's lock directory; catch-up runs and starts are not delayed."""
        for name, value in (("STARTUP_DELAY_SECONDS", 0), ("START_GAP_SECONDS", 0), ("QUEUE_POLL_SECONDS", 0.2),
                            ("WORKERS", workers)):
            patcher = patch.object(cron_jobs, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)
        if cron_jobs._STATE.status != "stopped":
            cron_jobs.stop(1)
        cron_jobs._STATE = cron_jobs._State()
        self.assertTrue(cron_jobs.start())
        self.addCleanup(cron_jobs.stop, 1)
        deadline = time.monotonic() + 5
        while cron_jobs._STATE.status != "running" and time.monotonic() < deadline:
            time.sleep(0.02)
        self.assertEqual(cron_jobs._STATE.status, "running")


class CronStoreTests(SchedulerMixin, TargetMixin, unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        patcher = patch.object(app_db, "DB_PATH", Path(self.temp.name) / "private" / "platform.sqlite3")
        patcher.start()
        self.addCleanup(patcher.stop)
        env = patch.dict(os.environ, {"MYFOREVER_STATE_DIR": self.temp.name})
        env.start()
        self.addCleanup(env.stop)
        app_db.init()
        cron_jobs._HISTORY["value"] = None
        self.base = self.start_target()
        self.start_scheduler()

    def job(self, **overrides):
        data = {"name": "Check", "kind": "health", "schedule": "*/5 * * * *", "timezone": "UTC",
                "config": {"url": self.base + "/ok"}}
        data.update(overrides)
        return cron_jobs.create_job(data)

    def wait_runs(self, job_id, count=1):
        deadline = time.monotonic() + 20
        while time.monotonic() < deadline:
            runs = cron_jobs.list_runs(job_id)["runs"]
            done = [run for run in runs if run["status"] not in ("queued", "running")]
            if len(done) >= count and len(done) == len(runs):
                return runs
            time.sleep(0.05)
        self.fail("runs did not finish")

    def test_validation(self):
        for bad, reason in (({"kind": "ftp"}, "job type"), ({"name": ""}, "name"), ({"schedule": "61 * * * *"}, "minute"),
                            ({"timezone": "Mars/Base"}, "timezone"), ({"config": {"url": "http://169.254.169.254"}}, "blocked"),
                            ({"config": {"url": self.base, "method": "POST"}}, "method"), ({"retries": 9}, "Retries"),
                            ({"config": {"url": self.base, "headers": [{"name": "Bad Name", "value": "x"}]}}, "header"),
                            ({"config": {"url": self.base, "headers": [{"name": "X", "value": "a\r\nb"}]}}, "line breaks"),
                            ({"kind": "script", "config": {"code": ""}}, "code"), ({"catchUp": "always"}, "Missed"), ({"catchUp": "all"}, "health check")):
            with self.assertRaises(ValueError) as caught:
                self.job(**bad)
            self.assertIn(reason.lower(), str(caught.exception).lower(), bad)

    def test_create_lists_with_description_next_run_and_masked_secrets(self):
        job = self.job(config={"url": self.base + "/ok", "headers": [{"name": "Authorization", "value": "Bearer abc"},
                                                                     {"name": "Accept", "value": "application/json"}]})
        self.assertEqual(job["description"], "Every 5 minutes")
        self.assertEqual(len(job["upcoming"]), 5)
        self.assertEqual([h["value"] for h in job["config"]["headers"]], [cron_jobs.MASK, "application/json"])
        listed = cron_jobs.list_jobs()
        self.assertEqual(listed[0]["config"]["headers"][0]["value"], cron_jobs.MASK)
        self.assertNotIn("Bearer abc", json.dumps(cron_jobs.overview()))
        # Saving the masked value keeps the secret; a new value replaces it.
        cron_jobs.update_job(job["id"], {**job, "name": "Renamed"})
        with app_db.connection() as db:
            stored = json.loads(db.execute("SELECT config FROM cron_jobs").fetchone()[0])
        self.assertEqual(stored["headers"][0]["value"], "Bearer abc")
        with self.assertRaises(ValueError):
            cron_jobs.update_job(job["id"], {**job, "config": {**job["config"], "headers": [{"name": "X-Token", "value": cron_jobs.MASK}]}})

    def test_summary_for_home(self):
        self.assertEqual(cron_jobs.summary()["jobs"], 0)
        bad = self.job(name="Broken", config={"url": self.base + "/fail"}, pauseAfter=1)
        self.job(name="Fine")
        cron_jobs.run_now(bad["id"])
        self.wait_runs(bad["id"])
        result = cron_jobs.summary()
        self.assertEqual((result["jobs"], result["enabled"], result["failing"], result["autoPaused"]), (2, 1, 1, 1))
        self.assertEqual((result["failingNames"], result["nextRun"]["name"]), (["Broken"], "Fine"))

    def test_job_limit(self):
        with patch.object(cron_jobs, "MAX_JOBS", 1):
            self.job()
            with self.assertRaises(cron_jobs.Conflict):
                self.job()

    def test_run_now_records_history_and_health_state(self):
        job = self.job()
        run_id = cron_jobs.run_now(job["id"])["runId"]
        runs = self.wait_runs(job["id"])
        self.assertEqual((runs[0]["id"], runs[0]["status"], runs[0]["trigger"]), (run_id, "success", "manual"))
        detail = cron_jobs.get_job(job["id"])
        self.assertEqual((detail["healthState"], detail["lastStatus"], detail["stats"]["uptime24h"]), ("up", "success", 100.0))
        self.assertEqual(cron_jobs.get_run(run_id)["httpStatus"], 200)

    def test_overlapping_scheduled_run_is_skipped_and_manual_run_conflicts(self):
        job = self.job(config={"url": self.base + "/slow"})
        cron_jobs.run_now(job["id"])
        with self.assertRaises(cron_jobs.Conflict):
            cron_jobs.run_now(job["id"])
        self.assertIsNone(cron_jobs._dispatch(job["id"], "schedule", time.time()))
        runs = self.wait_runs(job["id"], 2)
        self.assertEqual(sorted(run["status"] for run in runs), ["skipped", "success"])

    def test_failures_alert_once_per_streak_then_recovery_and_auto_pause(self):
        sent = []
        cron_jobs.save_alerts({"url": "https://hooks.example/x", "format": "json"})
        job = self.job(config={"url": self.base + "/fail"}, alertAfter=2, pauseAfter=3)
        with patch.object(cron_runners, "send_alert", lambda url, fmt, title, text, details: sent.append(title) or (True, "ok")):
            for count in range(1, 4):
                cron_jobs.run_now(job["id"])
                self.wait_runs(job["id"], count)
            time.sleep(0.2)
            self.assertEqual(sent, ["YouNode: Check is failing"])
            detail = cron_jobs.get_job(job["id"])
            self.assertEqual((detail["enabled"], detail["consecutiveFailures"], detail["healthState"]), (False, 3, "down"))
            self.assertIn("3 failures", detail["pausedReason"])
            self.assertIsNone(detail["nextRunAt"])
            cron_jobs.update_job(job["id"], {**detail, "enabled": True, "config": {"url": self.base + "/ok"}})
            cron_jobs.run_now(job["id"])
            self.wait_runs(job["id"], 4)
            time.sleep(0.2)
        self.assertEqual(sent, ["YouNode: Check is failing", "YouNode: Check recovered"])
        self.assertEqual(cron_jobs.get_job(job["id"])["consecutiveFailures"], 0)

    def test_retries(self):
        job = self.job(kind="http", config={"url": self.base + "/fail"}, retries=2, retryDelay=5)
        with patch.object(cron_jobs._STATE.stop, "wait", lambda seconds: False):
            cron_jobs.run_now(job["id"])
            runs = self.wait_runs(job["id"])
        self.assertEqual((runs[0]["status"], runs[0]["attempts"]), ("failed", 3))

    def test_scheduler_claims_each_run_once(self):
        job = self.job()
        with app_db.connection() as db:
            db.execute("UPDATE cron_jobs SET next_run_at=? WHERE id=?", (time.time() - 5, job["id"]))
        barrier = threading.Barrier(2)

        def tick():
            barrier.wait()
            cron_jobs._tick()

        threads = [threading.Thread(target=tick) for _ in range(2)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        runs = self.wait_runs(job["id"])
        self.assertEqual([(run["trigger"], run["status"]) for run in runs], [("schedule", "success")])
        self.assertGreater(datetime.fromisoformat(cron_jobs.get_job(job["id"])["nextRunAt"]).timestamp(), time.time())

    def test_missed_runs_after_downtime_are_caught_up_as_each_job_asks(self):
        skip = self.job(name="Skip", catchUp="skip")
        once = self.job(name="Once")  # the default: one catch-up run, however many were missed
        each = self.job(name="Each", kind="http", schedule="*/5 * * * *", catchUp="all")
        with app_db.connection() as db:
            db.execute("UPDATE cron_jobs SET next_run_at=?", (time.time() - 3 * 3600,))
        cron_jobs._tick()
        self.wait_runs(once["id"], 2)
        self.wait_runs(each["id"], 1 + cron_jobs.CATCH_UP_LIMIT)
        skipped = cron_jobs.list_runs(skip["id"])["runs"]
        self.assertEqual([(run["trigger"], run["status"]) for run in skipped], [("missed", "skipped")])
        self.assertRegex(skipped[0]["summary"], r"Missed 3[67] runs while YouNode was not running\.$")
        caught = cron_jobs.list_runs(once["id"])["runs"]
        self.assertEqual([(run["trigger"], run["status"]) for run in caught], [("catch-up", "success"), ("missed", "skipped")])
        self.assertIn("running it once now", caught[1]["summary"])
        runs = cron_jobs.list_runs(each["id"], limit=100)["runs"]
        backlog = [run for run in reversed(runs) if run["trigger"] == "catch-up"]
        self.assertEqual(len(backlog), cron_jobs.CATCH_UP_LIMIT)  # the latest 24, oldest first, each with its own time
        times = [run["scheduledFor"] for run in backlog]
        self.assertEqual(times, sorted(times))
        self.assertLess(time.time() - datetime.fromisoformat(times[-1]).timestamp(), 330)
        self.assertIn("running the latest 24 now", runs[-1]["summary"])
        self.assertEqual(cron_jobs._STATE.catch_up["jobs"], 3)
        self.assertEqual(cron_jobs._STATE.catch_up["queued"], 1 + cron_jobs.CATCH_UP_LIMIT)

    def test_catch_up_waits_for_the_startup_delay(self):
        job = self.job()
        cron_jobs._STATE.catch_up_after = time.time() + 60
        with app_db.connection() as db:
            db.execute("UPDATE cron_jobs SET next_run_at=?", (time.time() - 3600,))
        cron_jobs._tick()
        time.sleep(0.6)
        queue = cron_jobs.queue_info()
        self.assertEqual((queue["queuedCount"], queue["queued"][0]["trigger"]), (1, "catch-up"))
        self.assertIsNotNone(queue["catchUpAfter"])
        cron_jobs.run_now(self.job(name="Manual")["id"])  # other runs are not held back
        cron_jobs._STATE.catch_up_after = 0
        self.wait_runs(job["id"], 2)

    def test_queue_runs_at_most_the_worker_count_at_once(self):
        jobs = [self.job(name=f"Slow {index}", config={"url": self.base + "/slow"}) for index in range(4)]
        for job in jobs:
            cron_jobs.run_now(job["id"])
        busiest, deadline = 0, time.monotonic() + 15
        while time.monotonic() < deadline:
            queue = cron_jobs.queue_info()
            busiest = max(busiest, len(queue["running"]))
            if not queue["running"] and not queue["queuedCount"]:
                break
            time.sleep(0.05)
        self.assertEqual(busiest, 2)
        self.assertEqual({cron_jobs.list_runs(job["id"])["runs"][0]["status"] for job in jobs}, {"success"})

    def test_low_memory_runs_one_at_a_time(self):
        jobs = [self.job(name=f"Slow {index}", config={"url": self.base + "/slow"}) for index in range(3)]
        busiest = 0
        with patch.object(cron_jobs, "_free_memory", lambda: 100 * cron_jobs.MIB):
            for job in jobs:
                cron_jobs.run_now(job["id"])
            deadline = time.monotonic() + 20
            while time.monotonic() < deadline:
                queue = cron_jobs.queue_info()
                busiest = max(busiest, len(queue["running"]))
                if not queue["running"] and not queue["queuedCount"]:
                    break
                time.sleep(0.05)
        self.assertEqual(busiest, 1)

    def test_full_queue_skips_and_a_waiting_run_can_be_removed(self):
        cron_jobs.stop(1)  # no workers: runs stay queued
        first, second = self.job(name="First"), self.job(name="Second")
        with patch.object(cron_jobs, "MAX_QUEUE", 1):
            waiting = cron_jobs._dispatch(first["id"], "schedule", time.time())
            self.assertIsNone(cron_jobs._dispatch(second["id"], "schedule", time.time()))
            with self.assertRaises(cron_jobs.Conflict):
                cron_jobs._dispatch(second["id"], "manual")
        self.assertIn("queue was full", cron_jobs.list_runs(second["id"])["runs"][0]["summary"])
        self.assertEqual(cron_jobs.get_job(first["id"])["queued"], True)
        self.assertEqual(cron_jobs.api("POST", f"/api/cron/runs/{waiting}/cancel", "")[1]["status"], "skipped")
        self.assertEqual(cron_jobs.api("POST", f"/api/cron/runs/{waiting}/cancel", "")[0], 409)
        self.assertEqual(cron_jobs.queue_info()["queuedCount"], 0)

    def test_run_now_needs_a_running_scheduler(self):
        job = self.job()
        cron_jobs.stop(1)
        with self.assertRaises(cron_jobs.Conflict):
            cron_jobs.run_now(job["id"])

    def test_recovery_reruns_interrupted_runs_keeps_the_queue_and_drops_stale_scheduled_runs(self):
        cron_jobs.stop(1)
        rerun, skip = self.job(name="Rerun"), self.job(name="Skip", catchUp="skip")
        waiting, old = self.job(name="Waiting"), self.job(name="Old")
        with app_db.connection() as db:
            first = cron_jobs._insert_run(db, rerun["id"], "schedule", None, "running")
            second = cron_jobs._insert_run(db, skip["id"], "schedule", None, "running")
            kept = cron_jobs._insert_run(db, waiting["id"], "manual", None, "queued")
            stale = cron_jobs._insert_run(db, old["id"], "schedule", None, "queued")
            db.execute("UPDATE cron_runs SET queued_at=? WHERE id=?", (time.time() - 2 * 3600, stale))
        cron_jobs._recover(cron_jobs._STATE)
        self.assertEqual((cron_jobs.get_run(first)["status"], cron_jobs.get_run(second)["status"]), ("interrupted", "interrupted"))
        self.assertEqual([run["trigger"] for run in cron_jobs.list_runs(rerun["id"])["runs"]], ["catch-up", "schedule"])
        self.assertEqual(len(cron_jobs.list_runs(skip["id"])["runs"]), 1)
        self.assertEqual(cron_jobs.get_run(kept)["status"], "queued")
        self.assertEqual(cron_jobs.get_run(stale)["status"], "skipped")
        self.start_scheduler()  # the next server runs what was left waiting
        self.wait_runs(waiting["id"])
        self.assertEqual(cron_jobs.get_run(kept)["status"], "success")
        self.wait_runs(rerun["id"], 2)
        # A re-run that is itself interrupted is not repeated again, so a job that crashes YouNode cannot loop.
        again = cron_jobs.list_runs(rerun["id"])["runs"][0]["id"]
        with app_db.connection() as db:
            db.execute("UPDATE cron_runs SET status='running' WHERE id=?", (again,))
            cron_jobs._interrupt(db, again, "Interrupted")
        self.assertEqual(len(cron_jobs.list_runs(rerun["id"])["runs"]), 2)

    def test_deleting_keeps_history_and_restore_brings_it_back_paused(self):
        job = self.job()
        cron_jobs.run_now(job["id"])
        self.wait_runs(job["id"])
        self.assertEqual(cron_jobs.api("DELETE", f"/api/cron/jobs/{job['id']}", ""), (200, {"deleted": True, "historyKept": True}))
        self.assertEqual(cron_jobs.list_jobs(), [])
        self.assertEqual(len(cron_jobs.list_jobs(deleted=True)), 1)
        self.assertEqual(len(cron_jobs.list_runs(job["id"])["runs"]), 1)
        with app_db.connection() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM cron_runs").fetchone()[0], 1)
        restored = cron_jobs.set_state(job["id"], "restore")
        self.assertEqual((restored["enabled"], restored["deletedAt"]), (False, None))
        resumed = cron_jobs.set_state(job["id"], "resume")
        self.assertIsNotNone(resumed["nextRunAt"])

    def test_runs_pagination_and_filter(self):
        job = self.job()
        with app_db.connection() as db:
            for index in range(7):
                cron_jobs._insert_run(db, job["id"], "schedule", None, "failed" if index % 2 else "success")
        first = cron_jobs.list_runs(job["id"], limit=3)
        self.assertTrue(first["hasMore"])
        rest = cron_jobs.list_runs(job["id"], before=first["runs"][-1]["id"], limit=10)
        self.assertEqual(len(first["runs"]) + len(rest["runs"]), 7)
        self.assertFalse(rest["hasMore"])
        self.assertEqual(len(cron_jobs.list_runs(job["id"], status="failed")["runs"]), 3)

    def test_alert_settings_never_return_the_url(self):
        saved = cron_jobs.save_alerts({"url": "https://api.telegram.org/bot123:SECRET/sendMessage?chat_id=1", "format": "json"})
        self.assertEqual(saved, {"configured": True, "enabled": True, "format": "json", "host": "api.telegram.org"})
        self.assertNotIn("SECRET", json.dumps(cron_jobs.overview()))
        cron_jobs.save_alerts({"url": cron_jobs.MASK, "format": "text"})
        self.assertEqual(cron_jobs._alert_settings()["url"], "https://api.telegram.org/bot123:SECRET/sendMessage?chat_id=1")
        with self.assertRaises(ValueError):
            cron_jobs.save_alerts({"url": "file:///etc/passwd"})

    def test_test_run_stores_nothing(self):
        result = cron_jobs.test_run({"name": "Draft", "kind": "http", "schedule": "@hourly", "config": {"url": self.base + "/ok"}})
        self.assertEqual(result["status"], "success")
        with app_db.connection() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM cron_runs").fetchone()[0], 0)

    def test_stop_interrupts_runs_in_progress_keeps_waiting_runs_and_releases_the_lock(self):
        self.start_scheduler(workers=1)
        job = self.job(config={"url": self.base + "/slow"})
        later = self.job(name="Later")
        run_id = cron_jobs.run_now(job["id"])["runId"]
        waiting = cron_jobs.run_now(later["id"])["runId"]
        time.sleep(0.3)
        self.assertEqual(cron_jobs.stop(wait_seconds=0.1), 1)
        self.assertEqual(cron_jobs.get_run(run_id)["status"], "interrupted")
        self.assertEqual(cron_jobs.get_run(waiting)["status"], "queued")  # the next server runs it
        self.assertEqual(cron_jobs.list_runs(job["id"])["runs"][0]["trigger"], "catch-up")
        import fcntl
        with open(Path(self.temp.name) / "cron-scheduler.lock", "a+") as handle:
            fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)  # free: the next server can take over

    def test_migration_from_v5_keeps_clipboard_and_is_idempotent(self):
        path = Path(self.temp.name) / "old.sqlite3"
        with patch.object(app_db, "DB_PATH", path):
            app_db.init()
            app_db.clipboard_save("kept")
            with contextlib.closing(sqlite3.connect(path)) as db:
                db.execute("DROP TABLE cron_runs")
                db.execute("DROP TABLE cron_jobs")
                db.execute("PRAGMA user_version=5")
                db.commit()
            self.assertEqual(app_db.init()["schemaVersion"], 6)
            app_db.init()
            self.assertEqual(app_db.clipboard_current()["text"], "kept")
            with contextlib.closing(sqlite3.connect(path)) as db:
                self.assertEqual(db.execute("PRAGMA user_version").fetchone()[0], 6)
                tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            self.assertTrue({"cron_jobs", "cron_runs"} <= tables)


class CronRouteTests(SchedulerMixin, TargetMixin, unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        patcher = patch.object(app_db, "DB_PATH", Path(self.temp.name) / "private" / "platform.sqlite3")
        patcher.start()
        self.addCleanup(patcher.stop)
        env = patch.dict(os.environ, {"MYFOREVER_STATE_DIR": self.temp.name})
        env.start()
        self.addCleanup(env.stop)
        app_db.init()
        self.start_scheduler()
        self.http = ThreadingHTTPServer(("127.0.0.1", 0), FileHandler)
        self.http.password = "unit-test-password"
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        self.addCleanup(self.http.server_close)
        self.addCleanup(self.http.shutdown)
        self.server = f"http://127.0.0.1:{self.http.server_port}"
        self.token = "Basic " + base64.b64encode(b"admin:unit-test-password").decode()
        self.target_url = self.start_target()

    def call(self, path, method="GET", body=None, auth=True, origin=None):
        headers = {"Content-Type": "application/json"}
        if auth:
            headers["Authorization"] = self.token
        if origin:
            headers["Origin"] = origin
        data = json.dumps(body).encode() if body is not None else None
        try:
            with urlopen(Request(self.server + path, data=data, method=method, headers=headers), timeout=15) as response:
                return response.status, json.loads(response.read() or b"{}")
        except HTTPError as error:
            with error:
                return error.code, json.loads(error.read() or b"{}")

    def test_routes_need_auth_and_same_origin(self):
        self.assertEqual(self.call("/api/cron", auth=False)[0], 401)
        self.assertEqual(self.call("/api/cron/jobs", "POST", {}, auth=False)[0], 401)
        self.assertEqual(self.call("/api/cron/jobs", "POST", {"name": "x"}, origin="https://evil.example")[0], 403)
        self.assertEqual(self.call("/api/cron/jobs/1", "DELETE", origin="https://evil.example")[0], 403)

    def test_full_flow_over_http(self):
        status, capabilities = self.call("/api/capabilities")
        self.assertTrue(capabilities["cronJobs"])
        status, preview = self.call("/api/cron/preview?schedule=0%209%20*%20*%201-5&timezone=Asia/Kolkata&count=2")
        self.assertEqual((status, preview["description"], len(preview["next"])), (200, "At 09:00 on weekdays", 2))
        status, created = self.call("/api/cron/jobs", "POST", {"name": "Live", "kind": "http", "schedule": "@hourly",
                                                               "config": {"url": self.target_url + "/ok"}})
        self.assertEqual(status, 201)
        status, queued = self.call(f"/api/cron/jobs/{created['id']}/run", "POST", {})
        self.assertEqual(status, 202)
        deadline = time.monotonic() + 10
        while time.monotonic() < deadline:
            run = self.call(f"/api/cron/runs/{queued['runId']}")[1]
            if run["status"] not in ("queued", "running"):
                break
            time.sleep(0.05)
        self.assertEqual(run["status"], "success")
        self.assertIn("healthy", run["output"])
        status, overview = self.call("/api/cron")
        self.assertEqual((status, len(overview["jobs"]), overview["jobs"][0]["recent"][0]["status"]), (200, 1, "success"))
        self.assertEqual((overview["queue"]["queuedCount"], overview["limits"]["workers"]), (0, 2))
        self.assertEqual(self.call("/api/cron/queue")[1]["running"], [])
        self.assertEqual(self.call(f"/api/cron/jobs/{created['id']}/pause", "POST", {})[1]["enabled"], False)
        status, updated = self.call(f"/api/cron/jobs/{created['id']}", "PUT", {**created, "name": "Renamed"})
        self.assertEqual((status, updated["name"]), (200, "Renamed"))
        self.assertEqual(self.call("/api/cron/jobs", "POST", {"name": "x", "kind": "http", "schedule": "nope"})[0], 400)
        self.assertEqual(self.call("/api/cron/jobs/999")[0], 404)
        status, test = self.call("/api/cron/test", "POST", {"async": True, "name": "t", "kind": "http", "schedule": "@daily",
                                                            "config": {"url": self.target_url + "/ok"}})
        self.assertEqual(status, 202)
        self.assertIn("jobId", test)
        self.assertEqual(self.call(f"/api/cron/jobs/{created['id']}", "DELETE"), (200, {"deleted": True, "historyKept": True}))
        self.assertEqual(len(self.call(f"/api/cron/jobs/{created['id']}/runs")[1]["runs"]), 1)

    def test_large_script_bodies_fit(self):
        code = "// " + "x" * 60000 + "\nreturn 1"
        status, created = self.call("/api/cron/jobs", "POST", {"name": "Big", "kind": "script", "schedule": "@daily",
                                                               "config": {"code": code}})
        self.assertEqual(status, 201)
        self.assertEqual(len(self.call(f"/api/cron/jobs/{created['id']}")[1]["config"]["code"]), len(code))


if __name__ == "__main__":
    unittest.main()
