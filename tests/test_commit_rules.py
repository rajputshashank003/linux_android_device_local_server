import os
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "check_commit_message.sh"


class CommitMessageRuleTests(unittest.TestCase):
    def run_check(self, message, author="rajputshashank003"):
        with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False) as handle:
            handle.write(message)
        self.addCleanup(os.unlink, handle.name)
        env = {**os.environ, "GIT_AUTHOR_NAME": author, "GIT_AUTHOR_EMAIL": "a@example.invalid"}
        return subprocess.run(["sh", str(SCRIPT), handle.name], cwd=ROOT, env=env, capture_output=True, text=True)

    def test_plain_message_by_repo_owner_passes(self):
        self.assertEqual(self.run_check("feat: add thing\n\nBody text.\n").returncode, 0)

    def test_human_co_author_is_allowed(self):
        self.assertEqual(self.run_check("fix: x\n\nCo-authored-by: Jane Doe <jane@example.com>\n").returncode, 0)

    def test_other_author_is_rejected_with_fix_hint(self):
        result = self.run_check("fix: x\n", author="shashankwiz")
        self.assertEqual(result.returncode, 1)
        self.assertIn("git config user.name rajputshashank003", result.stderr)

    def test_agent_attribution_is_rejected(self):
        for message in (
            "fix: x\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n",
            "fix: x\n\nCo-authored-by: Codex <codex@openai.com>\n",
            "fix: x\n\nGenerated with Claude Code\n",
            "fix: x\n\nCreated by Cursor agent\n",
        ):
            with self.subTest(message=message):
                self.assertEqual(self.run_check(message).returncode, 1)


if __name__ == "__main__":
    unittest.main()
