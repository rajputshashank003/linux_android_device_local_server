"""Zero-downtime restarts: two real servers swap on one port under load, draining, the duplicate guard, and the
supervisor's hand-over decisions."""
import http.client
import os
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import dev_terminal  # noqa: E402
import handover  # noqa: E402
import pty_protocol  # noqa: E402
import lan_host  # noqa: E402
import server  # noqa: E402

SUPPORTED = handover.supported()


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def get(port, path="/", timeout=5):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=timeout)
    try:
        conn.request("GET", path)
        response = conn.getresponse()
        response.read()
        return response.status
    finally:
        conn.close()


@unittest.skipUnless(SUPPORTED, "SO_REUSEPORT hand-over is not available on this platform")
class RealServerHandoverTests(unittest.TestCase):
    """Starts server.py twice on one port, like the supervisor does, while a client keeps opening connections."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="younode-handover-")
        base = Path(self.tmp.name)
        self.port = free_port()
        self.env = dict(os.environ, HOME=str(base), TERMUX_SERVER_PASSWORD="handover-test-password",
                        MYFOREVER_DB_PATH=str(base / "db.sqlite3"), MYFOREVER_STATE_DIR=str(base / "state"),
                        MYFOREVER_PTY_HOST="0", MYFOREVER_DRAIN_SECONDS="5", PYTHONDONTWRITEBYTECODE="1")
        self.env.pop(handover.READY_ENV, None)
        self.procs = []

    def tearDown(self):
        for proc in self.procs:
            if proc.poll() is None:
                proc.kill()
            proc.wait(5)
            if proc.stdout:
                proc.stdout.close()
        self.tmp.cleanup()

    def start(self, ready_file=None):
        env = dict(self.env)
        if ready_file:
            env[handover.READY_ENV] = str(ready_file)
        proc = subprocess.Popen([sys.executable, "-u", str(ROOT / "server.py"), "--host", "127.0.0.1", "--port", str(self.port)],
                                cwd=ROOT, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        self.procs.append(proc)
        return proc

    def wait_until(self, check, timeout=30):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if check():
                return True
            time.sleep(0.05)
        return False

    def serving(self):
        try:
            return get(self.port, timeout=1) in (200, 302, 401)
        except OSError:
            return False

    def test_handover_under_load_refuses_no_request(self):
        old = self.start()
        self.assertTrue(self.wait_until(self.serving), "first server never answered")
        errors, ok, stop = [], [0], threading.Event()

        def hammer():
            while not stop.is_set():
                try:
                    get(self.port)
                    ok[0] += 1
                except OSError as exc:
                    errors.append(repr(exc))
                # About 400 new connections a second in total: busy for a phone, without exhausting the client's ports.
                time.sleep(0.01)

        workers = [threading.Thread(target=hammer, daemon=True) for _ in range(4)]
        for worker in workers:
            worker.start()
        ready = Path(self.tmp.name) / "state" / "ready.json"
        new = self.start(ready)
        self.assertTrue(self.wait_until(lambda: handover.ready_pid(ready) == new.pid), "new server never said it was ready")
        before = ok[0]
        old.send_signal(signal.SIGTERM)
        self.assertEqual(old.wait(15), 0)
        time.sleep(0.5)
        stop.set()
        for worker in workers:
            worker.join(10)
        self.assertGreater(before, 20)
        self.assertGreater(ok[0], before, "no requests were answered after the hand-over")
        self.assertIsNone(new.poll(), "the new server must keep running")
        self.assertEqual(errors, [], f"{len(errors)} request(s) failed during the hand-over, first: {errors[:3]}")
        output = old.stdout.read().decode(errors="replace")
        self.assertIn("Stopped serving", output)

    def test_background_job_survives_the_handover(self):
        """An AI answer running as a background job on the old server is still answered after the hand-over: the
        browser's polls reach the new server, which answers 503 (retry) until the old one hands the result over."""
        import base64
        import json
        launcher = Path(self.tmp.name) / "slow_job_server.py"
        launcher.write_text(
            "import sys, time\n"
            f"sys.path.insert(0, {str(ROOT)!r})\n"
            "import server\n"
            "def slow(self, route, data):\n"
            "    time.sleep(float(data.get('seconds', 3)))\n"
            "    self.json_reply(200, {'answer': 'finished', 'pid': __import__('os').getpid()})\n"
            "server.FileHandler.handle_post = slow\n"
            "sys.argv = ['server.py'] + sys.argv[1:]\n"
            "server.main()\n")
        auth = {"Authorization": "Basic " + base64.b64encode(b"admin:handover-test-password").decode()}

        def start(ready=None):
            env = dict(self.env)
            if ready:
                env[handover.READY_ENV] = str(ready)
            proc = subprocess.Popen([sys.executable, "-u", str(launcher), "--host", "127.0.0.1", "--port", str(self.port)],
                                    cwd=ROOT, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                    stderr=subprocess.STDOUT)
            self.procs.append(proc)
            return proc

        def call(method, path, body=None):
            conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
            try:
                headers = dict(auth, Origin=f"http://127.0.0.1:{self.port}", Host=f"127.0.0.1:{self.port}")
                if body is not None:
                    headers["Content-Type"] = "application/json"
                conn.request(method, path, body=json.dumps(body) if body is not None else None, headers=headers)
                response = conn.getresponse()
                return response.status, json.loads(response.read() or b"{}")
            finally:
                conn.close()

        old = start()
        self.assertTrue(self.wait_until(self.serving), "first server never answered")
        status, reply = call("POST", "/api/local-ai/chat", {"async": True, "seconds": 4})
        self.assertEqual(status, 202, reply)
        job = reply["jobId"]
        ready = Path(self.tmp.name) / "state" / "ready.json"
        new = start(ready)
        self.assertTrue(self.wait_until(lambda: handover.ready_pid(ready) == new.pid), "new server never said it was ready")
        old.send_signal(signal.SIGTERM)
        seen, result = set(), None
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline:
            status, body = call("GET", f"/api/jobs/{job}")
            seen.add(status)
            if status == 200 and body.get("state") == "done":
                result = body
                break
            time.sleep(0.1)
        self.assertNotIn(404, seen, "a poll was told the job is gone")
        self.assertIsNotNone(result, f"the job never finished; statuses seen: {seen}")
        self.assertEqual(result["result"]["answer"], "finished")
        self.assertEqual(result["result"]["pid"], old.pid, "the answer must come from the server that ran the job")
        self.assertEqual(old.wait(15), 0)
        self.assertIn("handed to the next server", old.stdout.read().decode(errors="replace"))
        status, body = call("GET", f"/api/jobs/{job}")
        self.assertEqual((status, body.get("state")), (200, "done"), "the new server keeps the result after the old one exits")

    def test_second_server_without_handover_is_refused(self):
        self.start()
        self.assertTrue(self.wait_until(self.serving))
        duplicate = self.start()
        self.assertNotEqual(duplicate.wait(30), 0)
        self.assertIn("already in use", duplicate.stdout.read().decode(errors="replace"))


@unittest.skipUnless(SUPPORTED and sys.platform != "win32", "needs SO_REUSEPORT and a POSIX shell")
class ShellSurvivesHandoverTests(unittest.TestCase):
    """The Codex case: a shell in the shell host keeps running through a hand-over, and the new server lists it."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="younode-shell-")
        base = Path(self.tmp.name)
        prefix = base / "prefix"
        (prefix / "bin").mkdir(parents=True)
        (prefix / "bin" / "bash").write_text('#!/bin/sh\nexec /bin/sh "$@"\n')
        os.chmod(prefix / "bin" / "bash", 0o755)
        (base / "home").mkdir()
        (base / "run").mkdir(mode=0o700)
        self.port = free_port()
        self.sock = base / "run" / "pty-host.sock"
        self.env = dict(os.environ, HOME=str(base / "home"), PREFIX=str(prefix), SHELL=str(prefix / "bin" / "bash"), LANG="C",
                        MYFOREVER_PTY_HOST="1", MYFOREVER_PTY_HOST_SOCKET=str(self.sock),
                        TERMUX_SERVER_PASSWORD="handover-test-password", MYFOREVER_DB_PATH=str(base / "db.sqlite3"),
                        MYFOREVER_STATE_DIR=str(base / "state"), MYFOREVER_DRAIN_SECONDS="5",
                        PYTHONDONTWRITEBYTECODE="1")
        self.env.pop(handover.READY_ENV, None)
        self.patch = mock.patch.dict(os.environ, {"MYFOREVER_PTY_HOST": "1", "MYFOREVER_PTY_HOST_SOCKET": str(self.sock)})
        self.patch.start()
        self.procs = []
        self.host = self.spawn([str(ROOT / "pty_host.py")], self.env)
        self.wait_until(self.host_answers)

    @staticmethod
    def host_answers():
        channel = pty_protocol.connect(timeout=0.5)
        if channel is None:
            return False
        channel.close()
        return True

    def tearDown(self):
        for proc in reversed(self.procs):
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(10)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait(5)
            if proc.stdout:
                proc.stdout.close()
        self.patch.stop()
        self.tmp.cleanup()

    def spawn(self, args, env):
        proc = subprocess.Popen([sys.executable, "-u", *args], cwd=ROOT, env=env, stdin=subprocess.DEVNULL,
                                stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        self.procs.append(proc)
        return proc

    def server(self, ready=None):
        env = dict(self.env)
        if ready:
            env[handover.READY_ENV] = str(ready)
        return self.spawn([str(ROOT / "server.py"), "--host", "127.0.0.1", "--port", str(self.port)], env)

    def wait_until(self, check, timeout=30):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            value = check()
            if value:
                return value
            time.sleep(0.05)
        raise AssertionError("condition not met in time")

    def listed_ids(self):
        import base64
        import json
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            token = base64.b64encode(b"admin:handover-test-password").decode()
            conn.request("GET", "/api/dev/sessions", headers={"Authorization": "Basic " + token})
            response = conn.getresponse()
            body = response.read()
            if response.status != 200:
                return None
            data = json.loads(body)
            items = data.get("sessions", data) if isinstance(data, dict) else data
            return [item["id"] for item in items]
        except OSError:
            return None
        finally:
            conn.close()

    def test_shell_keeps_running_and_is_listed_by_the_new_server(self):
        old = self.server()
        self.wait_until(lambda: self.listed_ids() is not None)
        reply = dev_terminal.host_request({"op": "create", "owner": "admin"})
        self.assertTrue(reply and reply["ok"], reply)
        sid = reply["session"]["id"]
        watcher = dev_terminal.RemoteSession.open("admin", reply["session"])
        try:
            watcher.write(b"i=0; while :; do i=$((i+1)); echo tick-$i; sleep 0.1; done\n")
            self.wait_until(lambda: b"tick-5" in watcher.replay(0)[0])
            ready = Path(self.tmp.name) / "state" / "ready.json"
            new = self.server(ready)
            self.wait_until(lambda: handover.ready_pid(ready) == new.pid)
            old.send_signal(signal.SIGTERM)
            self.assertEqual(old.wait(15), 0)
            self.assertIn(sid, self.wait_until(lambda: sid in (self.listed_ids() or []) and self.listed_ids()))
            listed = dev_terminal.host_request({"op": "list"})
            state = next(item for item in listed["sessions"] if item["id"] == sid)
            self.assertNotEqual(state.get("state"), "exited")
        finally:
            watcher.disconnect()
        # The loop kept counting through the hand-over: a fresh mirror sees output newer than before it.
        after = dev_terminal.RemoteSession.open("admin", state)
        try:
            seen = self.wait_until(lambda: [int(n) for n in __import__("re").findall(rb"tick-(\d+)", after.replay(0)[0])])
            first = max(seen)
            self.wait_until(lambda: max(int(n) for n in __import__("re").findall(rb"tick-(\d+)", after.replay(0)[0])) > first + 3)
        finally:
            after.terminate()


class SlowHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        time.sleep(0.6)
        body = b"done"
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_args):
        pass


class DrainTests(unittest.TestCase):
    def test_stop_finishes_the_request_in_progress(self):
        httpd = server.MyForeverHTTPServer(("127.0.0.1", 0), SlowHandler)
        port = httpd.server_address[1]
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        result = {}

        def slow_request():
            result["status"] = get(port)

        client = threading.Thread(target=slow_request)
        client.start()
        self.assertTrue(any(httpd.busy() or time.sleep(0.02) for _ in range(100)), "request never started")
        httpd.shutdown()
        httpd.stop_accepting()
        self.assertEqual(httpd.drain(5), 0)
        client.join(5)
        httpd.server_close()
        self.assertEqual(result.get("status"), 200)

    def test_websockets_do_not_hold_the_drain(self):
        httpd = server.MyForeverHTTPServer(("127.0.0.1", 0), SlowHandler)
        try:
            with httpd._active_lock:
                httpd._active = 1
            httpd._long_lived.add(threading.get_ident())
            self.assertEqual(httpd.busy(), 0)
            self.assertEqual(httpd.drain(0.1), 0)
        finally:
            httpd.server_close()


@unittest.skipUnless(sys.platform.startswith("linux") and SUPPORTED, "SO_REUSEPORT steering is Linux-only")
class SteeringTests(unittest.TestCase):
    """Closes the Linux race CI hit: a connection queued on the old socket as it closes is reset."""

    def listener(self, port=0):
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        self.addCleanup(sock.close)
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEPORT, 1)
        sock.bind(("127.0.0.1", port))
        sock.listen(128)
        sock.setblocking(False)
        return sock

    def queued(self, sock):
        count = 0
        while True:
            try:
                conn, _ = sock.accept()
            except BlockingIOError:
                return count
            conn.close()
            count += 1

    def test_new_connections_go_only_to_the_new_socket(self):
        old = self.listener()
        port = old.getsockname()[1]
        new = self.listener(port)
        self.assertTrue(handover.steer_new_connections(new))
        clients = []
        for _ in range(64):  # different source ports: without steering about half would land on the old socket
            client = socket.create_connection(("127.0.0.1", port), timeout=2)
            clients.append(client)
        time.sleep(0.2)
        try:
            self.assertEqual(self.queued(old), 0, "the old socket must receive no new connections")
            self.assertEqual(self.queued(new), 64)
        finally:
            for client in clients:
                client.close()

    def test_steering_is_harmless_once_the_old_socket_closes(self):
        old = self.listener()
        port = old.getsockname()[1]
        new = self.listener(port)
        self.assertTrue(handover.steer_new_connections(new))
        old.close()
        client = socket.create_connection(("127.0.0.1", port), timeout=2)
        time.sleep(0.1)
        try:
            self.assertEqual(self.queued(new), 1)
        finally:
            client.close()


class FakeProc:
    def __init__(self, pid, exit_after=None):
        self.pid, self.returncode, self.exit_after, self.terminated, self.polls = pid, None, exit_after, False, 0

    def poll(self):
        self.polls += 1
        if self.exit_after is not None and self.polls > self.exit_after:
            self.returncode = 1
        return self.returncode

    def terminate(self):
        self.terminated = True
        self.returncode = 0

    def kill(self):
        self.returncode = -9

    def wait(self, timeout=None):
        return self.returncode


class SupervisorHandoverTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.env = mock.patch.dict(os.environ, {"MYFOREVER_STATE_DIR": self.tmp.name})
        self.env.start()

    def tearDown(self):
        self.env.stop()
        self.tmp.cleanup()

    def test_ready_new_server_replaces_the_old_one(self):
        old, new = FakeProc(100), FakeProc(200)

        def popen(args, cwd, env):
            handover.write_json(Path(env[handover.READY_ENV]), {"pid": 200})
            return new

        proc, outcome, message = lan_host.handover_server(old, popen=popen, sleep=lambda _s: None)
        self.assertEqual((proc, outcome), (new, "ok"))
        self.assertTrue(old.terminated)
        self.assertFalse(new.terminated)
        self.assertIn("without closing port 8000", message)

    def test_supervisor_does_not_wait_for_the_old_server_to_drain(self):
        """The old server may finish AI answers for minutes: the supervisor only signals it, keeps its loop running,
        forgets it once it exits and kills it only past its deadline."""
        class Draining(FakeProc):
            def terminate(self):
                self.terminated = True  # still running: it is draining

            def wait(self, timeout=None):
                if self.returncode is None:
                    raise subprocess.TimeoutExpired("server.py", timeout)
                return self.returncode

        old, new = Draining(100), FakeProc(200)
        lan_host._RETIRED.clear()
        self.addCleanup(lan_host._RETIRED.clear)

        def popen(args, cwd, env):
            handover.write_json(Path(env[handover.READY_ENV]), {"pid": 200})
            return new

        proc, outcome, _message = lan_host.handover_server(old, popen=popen, sleep=lambda _s: None)
        self.assertEqual((proc, outcome), (new, "ok"))
        self.assertTrue(old.terminated)
        self.assertIsNone(old.returncode, "handover_server must not wait for or kill the draining server")
        lan_host.reap_retired(now=time.monotonic())
        self.assertEqual(len(lan_host._RETIRED), 1, "still draining: kept")
        lan_host.reap_retired(now=time.monotonic() + 10_000)
        self.assertEqual(old.returncode, -9, "past its deadline it is killed")
        self.assertEqual(lan_host._RETIRED, [])

        finished = Draining(300)
        lan_host.retire(finished)
        finished.returncode = 0
        lan_host.reap_retired()
        self.assertEqual(lan_host._RETIRED, [], "an old server that exited on its own is forgotten")

    def test_new_server_that_exits_keeps_the_old_one(self):
        old, new = FakeProc(100), FakeProc(200, exit_after=2)
        proc, outcome, message = lan_host.handover_server(old, popen=lambda *a, **k: new, sleep=lambda _s: None)
        self.assertEqual((proc, outcome), (old, "failed"))
        self.assertFalse(old.terminated)
        self.assertIn("keeps serving", message)

    def test_new_server_that_never_gets_ready_is_stopped(self):
        old, new = FakeProc(100), FakeProc(200)
        clock = iter(range(0, 10000, 50))
        with mock.patch.object(lan_host.time, "monotonic", lambda: next(clock)):
            proc, outcome, _message = lan_host.handover_server(old, start_timeout=120, popen=lambda *a, **k: new,
                                                               sleep=lambda _s: None)
        self.assertEqual((proc, outcome), (old, "failed"))
        self.assertTrue(new.terminated)
        self.assertFalse(old.terminated)

    def test_a_stale_ready_file_from_another_process_is_not_trusted(self):
        old, new = FakeProc(100), FakeProc(200, exit_after=3)

        def popen(args, cwd, env):
            handover.write_json(Path(env[handover.READY_ENV]), {"pid": 999})
            return new

        _proc, outcome, _message = lan_host.handover_server(old, popen=popen, sleep=lambda _s: None)
        self.assertEqual(outcome, "failed")

    def test_disabled_by_environment(self):
        with mock.patch.dict(os.environ, {"MYFOREVER_HANDOVER": "0"}):
            self.assertFalse(handover.supported())

    def test_result_is_recorded_privately(self):
        handover.record_result("ok", "Handed over.", old_pid=1, new_pid=2, seconds=1.5)
        data = handover.read_json(handover.result_path())
        self.assertEqual((data["outcome"], data["newPid"]), ("ok", 2))
        self.assertEqual(handover.result_path().stat().st_mode & 0o777, 0o600)


if __name__ == "__main__":
    unittest.main()
