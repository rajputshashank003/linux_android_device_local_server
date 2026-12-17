"""`myforever_service.sh deploy` and `restart`: pull, check, ask the supervisor for a hand-over, report the result."""
import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

# Stands in for lan_host.py --manage-server: says it can hand over, and answers SIGUSR1 like the real supervisor.
FAKE_SUPERVISOR = r'''
import json, os, signal, sys, time
state = sys.argv[3]
outcome = sys.argv[4]
def write(name, data):
    with open(os.path.join(state, name), "w") as handle:
        json.dump(data, handle)
write("supervisor.json", {"pid": os.getpid(), "handover": True, "at": time.time()})
def restart(_signum, _frame):
    with open(os.path.join(state, "signals.txt"), "a") as handle:
        handle.write("USR1\n")
    message = "Handed over to the new server in 0.4s without closing port 8000." if outcome == "ok" else \
        "The new server exited during startup (status 1); the current one keeps serving."
    write("handover.json", {"outcome": outcome, "message": message, "at": time.time()})
signal.signal(signal.SIGUSR1, restart)
open(os.path.join(state, "ready"), "w").close()
while True:
    time.sleep(0.2)
'''


def git(cwd, *args):
    subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True, text=True,
                   env={**os.environ, "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.invalid",
                        "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.invalid"})


@unittest.skipUnless(shutil.which("bash") and shutil.which("git") and sys.platform != "win32", "bash and git are required")
class DeployCommandTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        base = Path(self.tmp.name)
        self.remote = base / "remote.git"
        self.app = base / "app"
        self.home = base / "home"
        self.state = self.home / ".local" / "state" / "myforever"
        self.state.mkdir(parents=True)
        subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(self.remote)], check=True)
        git(base, "clone", "-q", str(self.remote), str(self.app))
        shutil.copy(ROOT / "myforever_service.sh", self.app / "myforever_service.sh")
        (self.app / "server.py").write_text("print('v1')\n")
        git(self.app, "add", "-A")
        git(self.app, "commit", "-q", "-m", "v1")
        git(self.app, "push", "-q", "origin", "HEAD:main")
        git(self.app, "branch", "-q", "--set-upstream-to=origin/main")
        self.writer = base / "writer"
        git(base, "clone", "-q", str(self.remote), str(self.writer))

    def push_change(self, name, content):
        (self.writer / name).write_text(content)
        git(self.writer, "add", "-A")
        git(self.writer, "commit", "-q", "-m", f"change {name}")
        git(self.writer, "push", "-q", "origin", "HEAD:main")

    def supervisor(self, outcome="ok"):
        script = Path(self.tmp.name) / "fake_supervisor.py"
        script.write_text(FAKE_SUPERVISOR)
        proc = subprocess.Popen([sys.executable, str(script), str(self.app / "lan_host.py"), "--manage-server",
                                 str(self.state), outcome])
        self.addCleanup(proc.wait)
        self.addCleanup(proc.kill)
        deadline = time.monotonic() + 10
        while not (self.state / "ready").exists() and time.monotonic() < deadline:
            time.sleep(0.05)
        (self.state / "supervisor.pid").write_text(f"{proc.pid}\n")
        return proc

    def run_service(self, *args):
        env = {**os.environ, "HOME": str(self.home), "MYFOREVER_SKIP_CLIENT_BUILD": "1"}
        env.pop("MYFOREVER_STATE_DIR", None)
        return subprocess.run(["bash", str(self.app / "myforever_service.sh"), *args], cwd=self.app, env=env,
                              capture_output=True, text=True, timeout=60)

    def signals(self):
        path = self.state / "signals.txt"
        return path.read_text().count("USR1") if path.exists() else 0

    def test_deploy_pulls_and_hands_over(self):
        self.supervisor()
        self.push_change("server.py", "print('v2')\n")
        result = self.run_service("deploy")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("without closing port 8000", result.stdout)
        self.assertIn("without downtime", result.stdout)
        self.assertEqual((self.app / "server.py").read_text(), "print('v2')\n")
        self.assertEqual(self.signals(), 1)
        self.assertNotIn("full restart", result.stdout)

    def test_deploy_that_rewrites_this_script_finishes_cleanly(self):
        """git pull replaces myforever_service.sh while bash is running it."""
        self.supervisor()
        script = (self.writer / "myforever_service.sh").read_text()
        self.push_change("myforever_service.sh", "#!/usr/bin/env bash\n# a much shorter header\n" + script.replace("Deployed", "Shipped") + "\n" * 50)
        result = self.run_service("deploy")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Deployed", result.stdout, "the run that started finishes with its own (old) text")
        self.assertNotIn("syntax error", result.stderr)
        self.assertEqual(self.signals(), 1)

    def test_up_to_date_does_not_restart(self):
        self.supervisor()
        result = self.run_service("deploy")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("Already up to date", result.stdout)
        self.assertEqual(self.signals(), 0)

    def test_code_that_does_not_compile_is_never_restarted_into(self):
        self.supervisor()
        self.push_change("server.py", "def broken(:\n")
        result = self.run_service("deploy")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("does not compile", result.stderr)
        self.assertIn("git reset --hard", result.stderr)
        self.assertEqual(self.signals(), 0)

    def test_supervisor_or_shell_host_change_is_called_out(self):
        self.supervisor()
        self.push_change("pty_host.py", "print('host v2')\n")
        result = self.run_service("deploy")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("pty_host.py", result.stdout)
        self.assertIn("full restart", result.stdout)

    def test_failed_handover_is_reported(self):
        self.supervisor(outcome="failed")
        self.push_change("server.py", "print('v2')\n")
        result = self.run_service("deploy")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("keeps serving", result.stderr)

    def test_local_changes_block_the_deploy(self):
        self.supervisor()
        (self.app / "server.py").write_text("print('edited here')\n")
        self.push_change("server.py", "print('v2')\n")
        result = self.run_service("deploy")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("uncommitted changes", result.stderr)
        self.assertEqual(self.signals(), 0)

    def test_restart_waits_for_and_reports_the_handover(self):
        self.supervisor()
        result = self.run_service("restart")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("without closing port 8000", result.stdout)
        self.assertIn("terminal shells kept running", result.stdout)

    def test_deploy_without_supervisor_is_refused(self):
        result = self.run_service("deploy")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("No verified supervisor", result.stderr)


if __name__ == "__main__":
    unittest.main()
