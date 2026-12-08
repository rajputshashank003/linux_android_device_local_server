import os
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "check_commit_message.sh"


class CommitMessageRuleTests(unittest.TestCase):
    """Runs the hook in a throwaway git repo so the real checkout's config never leaks in."""

    def setUp(self):
        self.repo = tempfile.TemporaryDirectory()
        self.addCleanup(self.repo.cleanup)
        self.env = {**os.environ, "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1"}
        subprocess.run(["git", "init", "-q", self.repo.name], env=self.env, check=True)

    def set_config(self, key, value):
        subprocess.run(["git", "-C", self.repo.name, "config", key, value], env=self.env, check=True)

    def run_check(self, message, author="Any Contributor", email="a@example.invalid"):
        path = Path(self.repo.name) / "MSG"
        path.write_text(message, encoding="utf-8")
        env = {**self.env, "GIT_AUTHOR_NAME": author, "GIT_AUTHOR_EMAIL": email}
        return subprocess.run(["sh", str(SCRIPT), str(path)], cwd=self.repo.name, env=env, capture_output=True, text=True)

    def test_any_contributor_passes_when_owner_config_is_unset(self):
        for author in ("Any Contributor", "shashankwiz", "rajputshashank003"):
            with self.subTest(author=author):
                self.assertEqual(self.run_check("feat: add thing\n\nBody text.\n", author=author).returncode, 0)

    def test_human_co_author_is_allowed(self):
        self.assertEqual(self.run_check("fix: x\n\nCo-authored-by: Jane Doe <jane@example.com>\n").returncode, 0)

    def test_owner_config_accepts_the_owner(self):
        self.set_config("myforever.requiredAuthor", "rajputshashank003")
        self.assertEqual(self.run_check("fix: x\n", author="rajputshashank003").returncode, 0)

    def test_owner_config_rejects_other_author_with_fix_hint(self):
        self.set_config("myforever.requiredAuthor", "rajputshashank003")
        result = self.run_check("fix: x\n", author="shashankwiz")
        self.assertEqual(result.returncode, 1)
        self.assertIn("git config user.name 'rajputshashank003'", result.stderr)

    def test_owner_email_config_rejects_other_email(self):
        self.set_config("myforever.requiredAuthor", "owner")
        self.set_config("myforever.requiredEmail", "owner@example.invalid")
        self.assertEqual(self.run_check("fix: x\n", author="owner", email="owner@example.invalid").returncode, 0)
        result = self.run_check("fix: x\n", author="owner", email="other@example.invalid")
        self.assertEqual(result.returncode, 1)
        self.assertIn("myforever.requiredEmail", result.stderr)

    def test_agent_attribution_is_rejected_with_or_without_owner_config(self):
        messages = (
            "fix: x\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n",
            "fix: x\n\nCo-authored-by: Codex <codex@openai.com>\n",
            "fix: x\n\nGenerated with Claude Code\n",
            "fix: x\n\nCreated by Cursor agent\n",
        )
        for configured in (False, True):
            if configured:
                self.set_config("myforever.requiredAuthor", "rajputshashank003")
            for message in messages:
                with self.subTest(configured=configured, message=message):
                    self.assertEqual(self.run_check(message, author="rajputshashank003").returncode, 1)


if __name__ == "__main__":
    unittest.main()
