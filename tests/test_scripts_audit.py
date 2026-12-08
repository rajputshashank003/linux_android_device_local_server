"""Behaviour tests for repo shell tooling (scripts/build_client.sh, service helpers, CI config)."""
import os
import shutil
import subprocess
import tempfile
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "scripts" / "build_client.sh"
TOOLS = ("bash", "sh", "find", "head", "mkdir", "dirname", "sed", "date", "cat", "rm", "touch", "printf", "env")

FAKE_NPM = """#!/bin/sh
[ "$1" = --version ] && { echo 10.0.0; exit 0; }
printf '%s\\n' "$*" >> "$NPM_LOG"
case "$1" in
  ci) [ -n "$FAIL_CI" ] && exit 3; mkdir -p node_modules; : > node_modules/.package-lock.json ;;
  run) [ -n "$FAIL_BUILD" ] && exit 4; mkdir -p dist/.vite; printf '{}' > dist/.vite/manifest.json ;;
esac
exit 0
"""


@unittest.skipUnless(shutil.which("bash"), "bash is required")
class BuildClientScriptTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        base = Path(self.tmp.name)
        self.repo = base / "repo"
        (self.repo / "scripts").mkdir(parents=True)
        shutil.copy2(BUILD, self.repo / "scripts" / "build_client.sh")
        self.client = self.repo / "client"
        (self.client / "src").mkdir(parents=True)
        for name in ("package.json", "package-lock.json", "index.html", "admin.html", "vite.config.ts"):
            (self.client / name).write_text("{}", encoding="utf-8")
        (self.client / "src" / "main.tsx").write_text("x", encoding="utf-8")
        # PATH with only the basic tools (no node/npm), plus an optional fake node/npm dir.
        self.tools = base / "tools"
        self.tools.mkdir()
        for tool in TOOLS:
            found = shutil.which(tool)
            if found:
                (self.tools / tool).symlink_to(found)
        self.fake = base / "fake"
        self.fake.mkdir()
        (self.fake / "npm").write_text(FAKE_NPM, encoding="utf-8")
        (self.fake / "node").write_text("#!/bin/sh\necho v22.0.0\n", encoding="utf-8")
        for name in ("npm", "node"):
            (self.fake / name).chmod(0o755)
        self.log = base / "npm.log"

    def run_build(self, *args, with_node=True, **extra_env):
        path = f"{self.fake}:{self.tools}" if with_node else str(self.tools)
        env = {"PATH": path, "HOME": self.tmp.name, "NPM_LOG": str(self.log), **extra_env}
        return subprocess.run([str(self.tools / "bash"), str(self.repo / "scripts" / "build_client.sh"), *args],
                              env=env, capture_output=True, text=True, timeout=30)

    def npm_calls(self):
        return self.log.read_text().splitlines() if self.log.exists() else []

    def make_fresh_build(self):
        (self.client / "node_modules").mkdir(exist_ok=True)
        (self.client / "node_modules" / ".package-lock.json").write_text("{}")
        manifest = self.client / "dist" / ".vite" / "manifest.json"
        manifest.parent.mkdir(parents=True, exist_ok=True)
        manifest.write_text("{}")
        old = time.time() - 100
        for path in self.client.rglob("*"):
            if "dist" not in path.parts and "node_modules" not in path.parts:
                os.utime(path, (old, old))
        return manifest

    def test_up_to_date_build_is_skipped(self):
        self.make_fresh_build()
        result = self.run_build("--auto")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("up to date", result.stdout)
        self.assertEqual(self.npm_calls(), [])

    def test_source_newer_than_manifest_rebuilds_without_reinstall(self):
        self.make_fresh_build()
        (self.client / "src" / "main.tsx").write_text("changed")
        result = self.run_build("--auto")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.npm_calls(), ["run build"])

    def test_missing_dist_installs_then_builds(self):
        result = self.run_build()
        self.assertEqual(result.returncode, 0, result.stderr)
        calls = self.npm_calls()
        self.assertEqual(calls[0].split()[0], "ci")
        self.assertEqual(calls[-1], "run build")
        self.assertTrue((self.client / "dist" / ".vite" / "manifest.json").is_file())

    def test_newer_lockfile_triggers_npm_ci(self):
        self.make_fresh_build()
        # Explicitly later than the install stamp and manifest: "now" can share their timestamp on fast filesystems.
        later = time.time() + 60
        os.utime(self.client / "package-lock.json", (later, later))
        self.run_build("--auto")
        self.assertEqual([c.split()[0] for c in self.npm_calls()], ["ci", "run"])

    def test_auto_without_node_warns_and_exits_zero(self):
        result = self.run_build("--auto", with_node=False)
        self.assertEqual(result.returncode, 0)
        self.assertIn("classic interface", result.stderr)
        self.assertIn("pkg install nodejs", result.stderr)
        self.assertIn("bash scripts/build_client.sh", result.stderr)

    def test_default_without_node_fails(self):
        self.assertNotEqual(self.run_build(with_node=False).returncode, 0)

    def test_auto_build_failure_still_exits_zero_but_force_reports_it(self):
        auto = self.run_build("--auto", FAIL_BUILD="1")
        self.assertEqual(auto.returncode, 0)
        self.assertIn("classic interface", auto.stderr)
        self.make_fresh_build()
        forced = self.run_build("--force", FAIL_BUILD="1")
        self.assertNotEqual(forced.returncode, 0)

    def test_force_rebuilds_even_when_fresh(self):
        self.make_fresh_build()
        self.assertEqual(self.run_build("--force").returncode, 0)
        self.assertEqual(self.npm_calls(), ["run build"])

    def test_stale_lock_from_dead_process_is_recovered(self):
        lock = self.client / ".build_client.lock"
        lock.mkdir()
        (lock / "pid").write_text("999999\n")
        self.assertEqual(self.run_build().returncode, 0)
        self.assertFalse(lock.exists())

    def test_unknown_option_is_rejected(self):
        self.assertEqual(self.run_build("--bogus").returncode, 2)


class StartupScriptsCallBuildTests(unittest.TestCase):
    def test_launchers_run_auto_build_and_honour_skip_variable(self):
        for name in ("run_myforever.sh", "start_myserver.sh", "myforever_service.sh"):
            text = (ROOT / name).read_text(encoding="utf-8")
            with self.subTest(script=name):
                self.assertIn("scripts/build_client.sh\" --auto", text)
                self.assertIn("MYFOREVER_SKIP_CLIENT_BUILD", text)


@unittest.skipUnless(shutil.which("bash") and shutil.which("python3"), "bash and python3 are required")
class DiagnoseProcessListingTests(unittest.TestCase):
    def test_cloudflare_check_matches_only_cloudflared_and_redacts_tokens(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            shutil.copy2(ROOT / "diagnose_myserver.sh", base / "diagnose_myserver.sh")
            (base / "shared").mkdir()
            fake = base / "bin"
            fake.mkdir()
            (fake / "ps").write_text(
                "#!/bin/sh\n"
                "echo 'u 1 0 0 00:00 ? 00:00 cloudflared tunnel run --token SECRETTOKENVALUE123'\n"
                "echo 'u 2 0 0 00:00 ? 00:00 /usr/bin/unrelated-runner --run-forever'\n",
                encoding="utf-8")
            (fake / "ps").chmod(0o755)
            env = {**os.environ, "PATH": f"{fake}:{os.environ.get('PATH', '')}"}
            result = subprocess.run(["bash", str(base / "diagnose_myserver.sh")], cwd=tmp, env=env,
                                    capture_output=True, text=True, timeout=90)
        self.assertNotIn("SECRETTOKENVALUE123", result.stdout + result.stderr)
        line = next(l for l in result.stdout.splitlines() if "Cloudflare connector" in l)
        self.assertIn("--token <redacted>", line)
        self.assertNotIn("unrelated-runner", line)


@unittest.skipUnless(shutil.which("bash") and shutil.which("python3"), "bash and python3 are required")
class ServiceManagerTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name) / "app"
        self.root.mkdir()
        self.home = Path(self.tmp.name) / "home"
        self.home.mkdir()
        shutil.copy(ROOT / "myforever_service.sh", self.root / "myforever_service.sh")
        (self.root / "myforever_service.sh").chmod(0o644)  # invoked as `bash script`, not executable

    def run_service(self, *args):
        env = {**os.environ, "HOME": str(self.home), "MYFOREVER_SKIP_CLIENT_BUILD": "1"}
        return subprocess.run(["bash", str(self.root / "myforever_service.sh"), *args], env=env,
                              capture_output=True, text=True, timeout=30)

    def test_restart_without_supervisor_falls_through_to_start(self):
        result = self.run_service("restart")
        # start runs (and refuses because the app files are absent) instead of failing to exec "$0".
        self.assertIn("Required MyForever file is missing", result.stderr)

    def test_status_recognises_running_supervisor_without_proc(self):
        # /proc is absent on macOS; the pid check must still identify the supervisor there.
        fake = subprocess.Popen(["python3", "-c", "import time; time.sleep(30)",
                                 str(self.root / "lan_host.py"), "--manage-server"])
        self.addCleanup(fake.wait)
        self.addCleanup(fake.kill)
        state = self.home / ".local" / "state" / "myforever"
        state.mkdir(parents=True)
        (state / "supervisor.pid").write_text(f"{fake.pid}\n")
        result = self.run_service("status")
        self.assertIn(f"Supervisor: running (pid {fake.pid})", result.stdout)


if __name__ == "__main__":
    unittest.main()
