import base64
import json
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from unittest.mock import patch

import app_db
from server import FileHandler


class ClipboardStoreTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.db_patch = patch.object(app_db, 'DB_PATH', Path(self.temp.name) / 'private' / 'platform.sqlite3')
        self.db_patch.start()
        app_db.init()

    def tearDown(self):
        self.db_patch.stop()
        self.temp.cleanup()

    def test_empty_clipboard_has_no_text_and_no_history(self):
        self.assertEqual(app_db.clipboard_current(), {'id': None, 'text': '', 'updated': None})
        self.assertEqual(app_db.clipboard_history(), [])

    def test_saves_become_current_and_history_is_newest_first(self):
        first = app_db.clipboard_save('first')
        second = app_db.clipboard_save('second\nline')
        self.assertEqual(app_db.clipboard_current()['text'], 'second\nline')
        history = app_db.clipboard_history()
        self.assertEqual([item['id'] for item in history], [second['id'], first['id']])
        self.assertEqual(history[0]['lines'], 2)
        self.assertEqual(history[0]['size'], len('second\nline'))

    def test_saving_identical_text_does_not_duplicate_history(self):
        app_db.clipboard_save('same')
        app_db.clipboard_save('same')
        self.assertEqual(len(app_db.clipboard_history()), 1)

    def test_long_text_is_stored_whole_and_previewed_short(self):
        text = 'é' * 200_000  # 400 KB, far above the old 32 KiB limit
        saved = app_db.clipboard_save(text)
        self.assertEqual(app_db.clipboard_item(saved['id'])['text'], text)
        preview = app_db.clipboard_history()[0]
        self.assertTrue(preview['truncated'])
        self.assertEqual(len(preview['preview']), app_db.CLIPBOARD_PREVIEW_CHARS)
        self.assertEqual(preview['size'], 400_000)

    def test_rejects_text_over_the_byte_limit(self):
        with patch.object(app_db, 'MAX_CLIPBOARD_BYTES', 10):
            with self.assertRaises(ValueError):
                app_db.clipboard_save('€' * 4)  # 12 bytes, 4 characters
            app_db.clipboard_save('€' * 3)

    def test_history_is_pruned_to_the_maximum(self):
        with patch.object(app_db, 'MAX_CLIPBOARD_HISTORY', 3):
            for index in range(5):
                app_db.clipboard_save(f'item {index}')
            self.assertEqual([item['preview'] for item in app_db.clipboard_history()], ['item 4', 'item 3', 'item 2'])

    def test_deleting_current_falls_back_to_previous_and_clear_empties(self):
        app_db.clipboard_save('older')
        newest = app_db.clipboard_save('newer')
        self.assertTrue(app_db.clipboard_delete(newest['id']))
        self.assertFalse(app_db.clipboard_delete(newest['id']))
        self.assertEqual(app_db.clipboard_current()['text'], 'older')
        self.assertEqual(app_db.clipboard_clear(), 1)
        self.assertEqual(app_db.clipboard_current()['text'], '')

    def test_clipboard_survives_a_new_connection(self):
        app_db.clipboard_save('persisted')
        app_db.init()
        self.assertEqual(app_db.clipboard_current()['text'], 'persisted')


class ClipboardRouteTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.db_patch = patch.object(app_db, 'DB_PATH', Path(self.temp.name) / 'private' / 'platform.sqlite3')
        self.db_patch.start()
        app_db.init()
        self.http = ThreadingHTTPServer(('127.0.0.1', 0), FileHandler)
        self.http.password = 'unit-test-password'
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        self.base = f'http://127.0.0.1:{self.http.server_port}'
        self.token = 'Basic ' + base64.b64encode(b'admin:unit-test-password').decode()

    def tearDown(self):
        self.http.shutdown()
        self.http.server_close()
        self.db_patch.stop()
        self.temp.cleanup()

    def call(self, path, method='GET', body=None, auth=True):
        headers = {'Content-Type': 'application/json'}
        if auth:
            headers['Authorization'] = self.token
        data = json.dumps(body).encode() if body is not None else None
        try:
            with urlopen(Request(self.base + path, data=data, method=method, headers=headers), timeout=10) as response:
                return response.status, json.loads(response.read() or b'{}')
        except HTTPError as error:
            return error.code, json.loads(error.read() or b'{}')

    def test_routes_require_authentication(self):
        for method, path in (('GET', '/api/clipboard'), ('GET', '/api/clipboard/history'), ('DELETE', '/api/clipboard/history')):
            status, _ = self.call(path, method, auth=False)
            self.assertEqual(status, 401, path)

    def test_put_get_history_item_and_delete(self):
        big = 'x' * 1_000_000
        status, saved = self.call('/api/clipboard', 'PUT', {'text': big})
        self.assertEqual(status, 200)
        self.call('/api/clipboard', 'PUT', {'text': 'small'})
        status, current = self.call('/api/clipboard')
        self.assertEqual((status, current['text']), (200, 'small'))
        status, history = self.call('/api/clipboard/history')
        self.assertEqual(status, 200)
        self.assertEqual(len(history['items']), 2)
        self.assertEqual(history['maxBytes'], app_db.MAX_CLIPBOARD_BYTES)
        status, item = self.call(f"/api/clipboard/history/{saved['id']}")
        self.assertEqual((status, len(item['text'])), (200, 1_000_000))
        status, _ = self.call(f"/api/clipboard/history/{saved['id']}", 'DELETE')
        self.assertEqual(status, 200)
        status, _ = self.call(f"/api/clipboard/history/{saved['id']}")
        self.assertEqual(status, 404)
        status, cleared = self.call('/api/clipboard/history', 'DELETE')
        self.assertEqual((status, cleared['deleted']), (200, 1))

    def test_rejects_oversized_and_invalid_text(self):
        with patch.object(app_db, 'MAX_CLIPBOARD_BYTES', 8):
            status, body = self.call('/api/clipboard', 'PUT', {'text': '123456789'})
            self.assertEqual(status, 413)
            self.assertIn('limited', body['error'])
        status, _ = self.call('/api/clipboard', 'PUT', {'text': 5})
        self.assertEqual(status, 400)

    def test_capabilities_advertise_clipboard_history(self):
        status, caps = self.call('/api/capabilities')
        self.assertEqual(status, 200)
        self.assertTrue(caps['clipboardHistory'])


if __name__ == '__main__':
    unittest.main()
