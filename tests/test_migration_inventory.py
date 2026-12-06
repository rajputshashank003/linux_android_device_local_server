import importlib.util
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("inventory_frontend", ROOT / "scripts" / "inventory_frontend.py")
INVENTORY = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(INVENTORY)


class MigrationInventoryTests(unittest.TestCase):
    def test_generated_inventory_matches_committed_reports(self):
        inventory, matrix = INVENTORY.generate(ROOT)
        self.assertEqual(inventory, (ROOT / "skills/migration/LEGACY_UI_INVENTORY.md").read_text(encoding="utf-8"))
        self.assertEqual(matrix, (ROOT / "skills/migration/PARITY_MATRIX.md").read_text(encoding="utf-8"))

    def test_scanner_finds_api_websocket_storage_timer_and_accessibility_contracts(self):
        result = INVENTORY.scan_text('''
          const terminalSettingsKey='myforever-dev-terminal-settings';
          localStorage.getItem(terminalSettingsKey);
          fetch('/api/health');
          api(`/api/conversations/${id}`);
          new WebSocket('wss://example.test/ws/chat');
          setInterval(refresh, 4000);
          <button id="send" role="button" aria-label="Send message"></button>
        ''')
        self.assertIn("/api/health", result["paths"])
        self.assertIn("/api/conversations/${id}", result["paths"])
        self.assertIn("wss://example.test/ws/chat", result["paths"])
        self.assertIn("myforever-dev-terminal-settings", result["storage"])
        self.assertEqual(len(result["timers"]), 1)
        self.assertIn("send", result["ids"])
        self.assertIn("button", result["roles"])
        self.assertIn("aria-label=Send message", result["aria"])

    def test_client_scan_finds_central_api_request_calls(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp)
            (src / "a.ts").write_text("apiRequest<Capabilities>('/api/capabilities'); apiRequest(`/api/list?path=${p}`);", encoding="utf-8")
            (src / "a.test.ts").write_text("apiRequest('/api/fixture-only');", encoding="utf-8")
            paths = INVENTORY._client_paths(src)
        self.assertEqual(paths, ["/api/capabilities", "/api/list?path=${p}"])


if __name__ == "__main__":
    unittest.main()
