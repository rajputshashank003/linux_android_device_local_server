"""scripts/check_pr_rules.py: branch naming and "code changes keep the skills current"."""
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "check_pr_rules.py"
sys.path.insert(0, str(ROOT / "scripts"))
import check_pr_rules as rules  # noqa: E402


class BranchNameTests(unittest.TestCase):
    def test_typed_dash_names_are_accepted(self):
        for name in ("feat-smart-clipboard", "fix-terminal-stability", "chore-agent-rules", "refactor-terminal-socket", "fix-v1.2_hotfix"):
            with self.subTest(name=name):
                self.assertEqual(rules.check_branch(name), [])

    def test_slash_style_and_other_names_are_rejected(self):
        for name in ("feat/smart-clipboard", "fix/terminal", "chore/x", "feature-x", "Feat-x", "feat-", "feat-Upper", "my-branch", "feat-a b",
                     "docs-readme", "perf-terminal-smooth", "test-x", "ci-x", "build-x", "revert-x"):
            with self.subTest(name=name):
                errors = rules.check_branch(name)
                self.assertEqual(len(errors), 1)
                self.assertIn("<type>-<short-name>", errors[0])

    def test_bot_and_main_branches_are_exempt(self):
        for name in ("main", "dependabot/npm_and_yarn/client/vite-6.0.0", "renovate/node-22", ""):
            with self.subTest(name=name):
                self.assertEqual(rules.check_branch(name), [])


class ClassificationTests(unittest.TestCase):
    def test_code_and_knowledge_paths(self):
        for path in ("server.py", "dev.html", "scripts/build_client.sh", "client/src/screens/DevTerminal/connection.ts", "termux/boot/10-myforever.sh"):
            self.assertTrue(rules.is_code(path), path)
        for path in ("tests/test_x.py", "client/src/a.test.tsx", "assets/xterm/xterm.js", "client/e2e/a.spec.ts",
                     "skills/BACKEND.md", "README.md", "client/package.json", ".github/workflows/ci.yml"):
            self.assertFalse(rules.is_code(path), path)
        for path in ("skills/modules/X.md", "summary.md", "docs/termux-reliability.md", "AGENTS.md"):
            self.assertTrue(rules.is_knowledge(path), path)

    def test_index_entry_names(self):
        self.assertEqual(rules.needs_index_entry("backup.py"), "backup.py")
        self.assertEqual(rules.needs_index_entry("scripts/backup.sh"), "scripts/backup.sh")
        self.assertEqual(rules.needs_index_entry("client/src/screens/Backup/Backup.tsx"), "Backup")
        self.assertIsNone(rules.needs_index_entry("client/src/utils/format.ts"))
        self.assertIsNone(rules.needs_index_entry("tests/test_backup.py"))


@unittest.skipUnless(shutil.which("git"), "git is required")
class KnowledgeRuleTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.repo = Path(self.tmp.name)
        self.git("init", "-q", "-b", "main")
        self.git("config", "user.email", "test@example.com")
        self.git("config", "user.name", "Test")
        self.git("config", "core.hooksPath", "/dev/null")
        # The script is copied into scripts/ to run; keep that copy out of the changes it inspects.
        (self.repo / ".git" / "info").mkdir(parents=True, exist_ok=True)
        (self.repo / ".git" / "info" / "exclude").write_text("scripts/\n", encoding="utf-8")
        self.write("server.py", "print('v1')\n")
        self.write("skills/FILE_INDEX.md", "| server.py | Server |\n")
        self.write("summary.md", "Summary\n")
        self.commit("base")
        self.git("checkout", "-q", "-b", "feat-change")

    def git(self, *args):
        return subprocess.run(("git", *args), cwd=self.repo, check=True, capture_output=True, text=True).stdout

    def write(self, path, text):
        target = self.repo / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text, encoding="utf-8")

    def commit(self, message):
        self.git("add", "-A")
        self.git("commit", "-q", "-m", message)

    def run_script(self, *extra):
        script = self.repo / "scripts" / "check_pr_rules.py"
        script.parent.mkdir(exist_ok=True)
        shutil.copy2(SCRIPT, script)
        return subprocess.run([sys.executable, str(script), "--base", "main", *extra], cwd=self.repo,
                              capture_output=True, text=True, timeout=30)

    def test_code_change_without_knowledge_update_fails_with_guidance(self):
        self.write("server.py", "print('v2')\n")
        self.commit("change code only")
        result = self.run_script()
        self.assertEqual(result.returncode, 1)
        self.assertIn("without a skills/docs update: server.py", result.stderr)
        self.assertIn("no-docs-needed", result.stderr)

    def test_code_change_with_skills_update_passes(self):
        self.write("server.py", "print('v2')\n")
        self.write("skills/FILE_INDEX.md", "| server.py | Server, now v2 |\n")
        self.commit("code and skills")
        result = self.run_script()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("[OK]", result.stdout)

    def test_tests_and_docs_only_changes_pass(self):
        self.write("tests/test_server.py", "x = 1\n")
        self.write("docs/notes.md", "Notes\n")
        self.commit("tests and docs")
        self.assertEqual(self.run_script().returncode, 0)

    def test_label_skips_the_knowledge_rules(self):
        self.write("server.py", "print('v2')\n")
        self.commit("change code only")
        self.assertEqual(self.run_script("--no-docs-needed").returncode, 0)

    def test_new_module_must_be_mentioned_in_skills(self):
        self.write("backup.py", "pass\n")
        self.write("client/src/screens/Backup/Backup.tsx", "export {}\n")
        self.write("summary.md", "Summary with backup\n")
        self.commit("new module, not indexed")
        result = self.run_script()
        self.assertEqual(result.returncode, 1)
        self.assertIn("not mentioned anywhere under skills/: Backup, backup.py", result.stderr)
        self.write("skills/FILE_INDEX.md", "| server.py | Server |\n| backup.py | Backups |\n")
        self.write("skills/modules/BACKUP.md", "The Backup screen restores archives.\n")
        self.commit("index the new module")
        self.assertEqual(self.run_script().returncode, 0)

    def test_branch_name_is_checked_with_the_knowledge_rules(self):
        self.write("tests/test_server.py", "x = 1\n")
        self.commit("tests only")
        result = self.run_script("--branch", "feat/slash-style")
        self.assertEqual(result.returncode, 1)
        self.assertIn("feat/slash-style", result.stderr)
        self.assertEqual(self.run_script().returncode, 0)  # current branch feat-change

    def test_unknown_base_is_reported(self):
        result = self.run_script("--base", "origin/missing")
        self.assertEqual(result.returncode, 1)
        self.assertIn("Could not compare with origin/missing", result.stderr)


if __name__ == "__main__":
    unittest.main()
