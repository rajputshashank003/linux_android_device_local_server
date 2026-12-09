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
TOOLS = ("bash", "sh", "find", "head", "mkdir", "dirname", "sed", "date", "cat", "rm", "touch", "printf", "env", "mv", "sleep", "nohup", "setsid")

FAKE_NPM = """#!/bin/sh
[ "$1" = --version ] && { echo 10.0.0; exit 0; }
printf '%s\\n' "$*" >> "$NPM_LOG"
case "$1" in
  ci) [ -n "$FAIL_CI" ] && exit 3; mkdir -p node_modules; : > node_modules/.package-lock.json ;;
  run)
    # npm run build -- --outDir <dir> --emptyOutDir: write where asked (default dist), like Vite.
    out=dist; prev=
    for arg in "$@"; do [ "$prev" = --outDir ] && out=$arg; prev=$arg; done
    rm -rf "$out"  # Vite empties its output directory before writing
    [ -n "$SLOW_BUILD" ] && sleep "$SLOW_BUILD"
    [ -n "$FAIL_BUILD" ] && { mkdir -p "$out"; printf partial > "$out/partial.js"; exit 4; }
    mkdir -p "$out/.vite"; printf '{}' > "$out/.vite/manifest.json"; printf new > "$out/build-marker" ;;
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

    def build_calls(self):
        return sum(1 for call in self.npm_calls() if call.startswith("run build"))

    def leftovers(self):
        return sorted(p.name for p in self.client.iterdir() if p.name.startswith((".dist-build-", ".dist-old-")))

    def wait_for(self, condition, timeout=10):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if condition():
                return True
            time.sleep(0.05)
        return False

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
        self.assertEqual(self.build_calls(), 1)

    def test_missing_dist_installs_then_builds(self):
        result = self.run_build()
        self.assertEqual(result.returncode, 0, result.stderr)
        calls = self.npm_calls()
        self.assertEqual(calls[0].split()[0], "ci")
        self.assertTrue(calls[-1].startswith("run build -- --outDir "), calls[-1])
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
        self.assertEqual(self.build_calls(), 1)

    def test_stale_lock_from_dead_process_is_recovered(self):
        lock = self.client / ".build_client.lock"
        lock.mkdir()
        (lock / "pid").write_text("999999\n")
        self.assertEqual(self.run_build().returncode, 0)
        self.assertFalse(lock.exists())

    def test_unknown_option_is_rejected(self):
        self.assertEqual(self.run_build("--bogus").returncode, 2)

    def test_successful_build_replaces_dist_without_leftovers(self):
        manifest = self.make_fresh_build()
        (manifest.parent.parent / "old-asset.js").write_text("old")
        self.assertEqual(self.run_build("--force").returncode, 0)
        self.assertTrue((self.client / "dist" / "build-marker").is_file())
        self.assertFalse((self.client / "dist" / "old-asset.js").exists())
        self.assertEqual(self.leftovers(), [])

    def test_failed_build_keeps_the_previous_dist_intact(self):
        manifest = self.make_fresh_build()
        (manifest.parent.parent / "old-asset.js").write_text("old")
        self.assertNotEqual(self.run_build("--force", FAIL_BUILD="1").returncode, 0)
        self.assertEqual((self.client / "dist" / "old-asset.js").read_text(), "old")
        self.assertTrue(manifest.is_file())
        self.assertFalse((self.client / "dist" / "partial.js").exists())
        self.assertEqual(self.leftovers(), [])

    def test_live_dist_is_untouched_while_a_build_runs(self):
        manifest = self.make_fresh_build()
        proc = subprocess.Popen([str(self.tools / "bash"), str(self.repo / "scripts" / "build_client.sh"), "--force"],
                                env={"PATH": f"{self.fake}:{self.tools}", "HOME": self.tmp.name, "NPM_LOG": str(self.log),
                                     "SLOW_BUILD": "1"}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.addCleanup(proc.wait)
        self.assertTrue(self.wait_for(lambda: self.build_calls() == 1))
        self.assertTrue(manifest.is_file())  # still served while the new build is written elsewhere
        self.assertFalse((self.client / "dist" / "build-marker").exists())
        self.assertEqual(proc.wait(timeout=20), 0)
        self.assertTrue((self.client / "dist" / "build-marker").is_file())

    def test_detach_returns_at_once_and_builds_in_the_background(self):
        state = Path(self.tmp.name) / "state"
        started = time.monotonic()
        result = self.run_build("--detach", SLOW_BUILD="2", MYFOREVER_STATE_DIR=str(state))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertLess(time.monotonic() - started, 1.5)
        self.assertIn("in the background", result.stdout)
        self.assertFalse((self.client / "dist").exists())
        self.assertTrue(self.wait_for(lambda: (self.client / "dist" / "build-marker").is_file(), timeout=20))
        self.assertTrue(self.wait_for(lambda: not (self.client / ".build_client.lock").exists()))
        self.assertIn("client/dist is ready", (state / "client-build.log").read_text())
        self.assertEqual(oct((state / "client-build.log").stat().st_mode & 0o777), "0o600")

    def test_detach_does_nothing_when_up_to_date_or_without_node(self):
        self.make_fresh_build()
        result = self.run_build("--detach")
        self.assertIn("up to date", result.stdout)
        self.assertEqual(self.npm_calls(), [])
        (self.client / "src" / "main.tsx").write_text("changed")
        result = self.run_build("--detach", with_node=False)
        self.assertEqual(result.returncode, 0)
        self.assertIn("classic interface", result.stderr)
        time.sleep(0.3)
        self.assertEqual(self.npm_calls(), [])


class StartupScriptsCallBuildTests(unittest.TestCase):
    def test_launchers_build_in_the_background_and_honour_skip_variable(self):
        for name in ("run_myforever.sh", "start_myserver.sh", "myforever_service.sh"):
            text = (ROOT / name).read_text(encoding="utf-8")
            with self.subTest(script=name):
                self.assertIn("scripts/build_client.sh\" --detach", text)
                self.assertNotIn("scripts/build_client.sh\" --auto", text)  # a foreground build would delay startup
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

    def run_service(self, *args, skip_build=True):
        env = {**os.environ, "HOME": str(self.home)}
        if skip_build:
            env["MYFOREVER_SKIP_CLIENT_BUILD"] = "1"
        else:
            env.pop("MYFOREVER_SKIP_CLIENT_BUILD", None)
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

    def prepare_start(self):
        for name in ("server.py", "lan_access.py", "mdns_advertise.py"):
            (self.root / name).write_text("", encoding="utf-8")
        (self.root / "lan_host.py").write_text("import time\ntime.sleep(30)\n", encoding="utf-8")
        (self.root / "shared").mkdir()
        config = self.home / ".config" / "myforever"
        config.mkdir(parents=True)
        (config / "server_password").write_text("unit-test-only\n")
        (self.root / "scripts").mkdir()
        self.record = Path(self.tmp.name) / "build-call.txt"
        state = self.home / ".local" / "state" / "myforever"
        # Records the arguments and whether the supervisor was already running when the build was asked for.
        (self.root / "scripts" / "build_client.sh").write_text(
            f'pid=$(cat "{state}/supervisor.pid" 2>/dev/null)\n'
            f'running=no; [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null && running=yes\n'
            f'printf "%s %s %s\\n" "$*" "$running" "$MYFOREVER_STATE_DIR" > "{self.record}"\n', encoding="utf-8")
        self.addCleanup(self.stop_supervisor, state / "supervisor.pid")
        return state

    def stop_supervisor(self, pidfile):
        if pidfile.exists():
            try:
                os.kill(int(pidfile.read_text().strip()), 9)
            except (OSError, ValueError):
                pass

    def test_start_launches_the_supervisor_before_the_client_build(self):
        state = self.prepare_start()
        result = self.run_service("start", skip_build=False)
        self.assertIn("Started MyForever supervisor", result.stdout, result.stderr)
        self.assertEqual(self.record.read_text().split(), ["--detach", "yes", str(state)])

    def test_start_skips_the_client_build_when_asked(self):
        self.prepare_start()
        result = self.run_service("start", skip_build=True)
        self.assertIn("Started MyForever supervisor", result.stdout, result.stderr)
        self.assertFalse(self.record.exists())


if __name__ == "__main__":
    unittest.main()
