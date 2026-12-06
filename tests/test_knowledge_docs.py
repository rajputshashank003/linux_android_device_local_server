"""Tests for the lightweight repository knowledge validator."""
import importlib.util
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("validate_knowledge", ROOT / "scripts" / "validate_knowledge.py")
VALIDATOR = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(VALIDATOR)


class KnowledgeDocsTests(unittest.TestCase):
    def test_repository_knowledge_and_local_links_validate(self):
        self.assertEqual(VALIDATOR.validate(), [])

    def test_validator_reports_missing_required_file(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "skills").mkdir()
            (root / "skills" / "README.md").write_text("A" * 100, encoding="utf-8")
            errors = VALIDATOR.validate(root)
        self.assertTrue(any("missing required document" in error for error in errors))

    def test_validator_reports_broken_local_link(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for name in VALIDATOR.REQUIRED:
                path = root / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text("A" * 100, encoding="utf-8")
            (root / "skills" / "README.md").write_text("[missing](absent.md)" + "A" * 100, encoding="utf-8")
            errors = VALIDATOR.validate(root)
        self.assertTrue(any("broken local link" in error for error in errors))


if __name__ == "__main__":
    unittest.main()
