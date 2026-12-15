import base64
import json
import tempfile
import threading
import time
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from unittest.mock import patch

import server_logs
import server
from server import FileHandler


class ServerLogTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.log_dir = Path(self.temp.name)
        self.audit_file = self.log_dir / 'activity.log'
        self.dir_patch = patch.object(server_logs, 'LOG_DIR', self.log_dir)
        self.file_patch = patch.object(server_logs, 'AUDIT_FILE', self.audit_file)
        self.dir_patch.start(); self.file_patch.start()

    def tearDown(self):
        server_logs.flush()  # queued events belong to this test's temporary directory
        self.file_patch.stop(); self.dir_patch.stop(); self.temp.cleanup()

    def test_search_terms_are_logged_but_secrets_are_redacted(self):
        server_logs.record('file.search', '192.0.2.4', search='lecture notes', result_count=3,
                           authorization='do-not-log')
        entry = server_logs.logs()['events'][-1]
        self.assertEqual(entry['details']['search'], 'lecture notes')
        self.assertNotIn('authorization', entry['details'])
        self.assertNotIn('do-not-log', self.audit_file.read_text())
        self.assertEqual(self.audit_file.stat().st_mode & 0o777, 0o600)

    def test_sensitive_search_text_is_redacted(self):
        secret_like = 'sk-or-v1-' + 'a' * 40
        server_logs.record('file.search', '192.0.2.4', search=secret_like)
        self.assertEqual(server_logs.logs()['events'][-1]['details']['search'],
                         '[redacted sensitive-looking value]')

    def test_rotation_keeps_recent_entries_bounded(self):
        with patch.object(server_logs, 'MAX_BYTES', 220):
            for index in range(8):
                server_logs.record('http.request', '192.0.2.4', route='/api/list', http_status=200,
                                   outcome=f'event-{index}')
            server_logs.flush()
        self.assertTrue((self.log_dir / 'activity.log.1').exists())
        self.assertLessEqual(len(server_logs.logs(500)['events']), 6)

    def test_file_search_term_is_audited_without_query_in_access_route(self):
        shared = self.log_dir / 'shared'; shared.mkdir()
        (shared / 'lecture notes.txt').write_text('private test data', encoding='utf-8')
        server.password = 'test-password'
        http = ThreadingHTTPServer(('127.0.0.1', 0), FileHandler)
        http.password = 'test-password'
        thread = threading.Thread(target=http.serve_forever, daemon=True); thread.start()
        auth = 'Basic ' + base64.b64encode(b'admin:test-password').decode()
        base = f'http://127.0.0.1:{http.server_port}'
        try:
            with patch.object(server, 'ROOT', shared):
                req = Request(base + '/api/search?q=lecture%20notes', headers={'Authorization': auth})
                with urlopen(req, timeout=3) as response:
                    self.assertEqual(json.loads(response.read())['items'][0]['name'], 'lecture notes.txt')
            entry = next(item for item in reversed(server_logs.logs()['events']) if item['event'] == 'file.search')
            self.assertEqual(entry['details']['search'], 'lecture notes')
            self.assertEqual(entry['details']['result_count'], 1)
            self.assertNotIn('lecture%20notes', self.audit_file.read_text())
        finally:
            http.shutdown(); http.server_close(); thread.join(timeout=2)

    def test_component_logs_redact_query_strings_and_credentials(self):
        component = self.log_dir / 'service.log'
        component.write_text('GET /api/search?q=private%20term 200 Authorization: Bearer abcdefghijklmnop token=secret-value\n', encoding='utf-8')
        line = server_logs._component_tail(component, 'test')[0]['line']
        self.assertIn('[query omitted]', line)
        self.assertIn('[redacted]', line)
        self.assertNotIn('private%20term', line)
        self.assertNotIn('abcdefghijklmnop', line)
        self.assertNotIn('secret-value', line)

    def test_logs_endpoint_requires_existing_server_authentication(self):
        server_logs.record('file.search', '127.0.0.1', search='dsa pdf', result_count=1)
        server = ThreadingHTTPServer(('127.0.0.1', 0), FileHandler)
        server.password = 'test-password'
        thread = threading.Thread(target=server.serve_forever, daemon=True); thread.start()
        url = f'http://127.0.0.1:{server.server_port}/api/logs'
        try:
            with self.assertRaises(HTTPError) as err:
                urlopen(url, timeout=3)
            self.assertEqual(err.exception.code, 401)
            auth = 'Basic ' + base64.b64encode(b'admin:test-password').decode()
            with urlopen(Request(url, headers={'Authorization': auth}), timeout=3) as response:
                result = json.loads(response.read())
            self.assertEqual(result['events'][-1]['details']['search'], 'dsa pdf')
            self.assertTrue(any(item['source'] == 'supervisor' for item in result['components']))
        finally:
            server.shutdown(); server.server_close(); thread.join(timeout=2)


class BufferedAuditTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.audit_file = Path(self.temp.name) / 'activity.log'
        self.patches = [patch.object(server_logs, 'LOG_DIR', Path(self.temp.name)),
                        patch.object(server_logs, 'AUDIT_FILE', self.audit_file)]
        for item in self.patches:
            item.start()

    def tearDown(self):
        server_logs.flush()
        for item in reversed(self.patches):
            item.stop()
        self.temp.cleanup()

    def test_record_does_not_wait_for_the_disk_but_every_event_is_written(self):
        with patch.object(server_logs, 'FLUSH_SECONDS', 30):
            with patch.object(server_logs, '_append', side_effect=AssertionError('record wrote synchronously')):
                server_logs.record('http.request', '192.0.2.4', route='/a', http_status=200)
            server_logs.flush()
        self.assertEqual(json.loads(self.audit_file.read_text())['details']['route'], '/a')

    def test_writer_thread_flushes_within_a_few_seconds(self):
        server_logs.record('http.request', '192.0.2.4', route='/b', http_status=200)
        deadline = time.monotonic() + 5
        while not self.audit_file.exists() and time.monotonic() < deadline:
            time.sleep(0.05)
        self.assertIn('/b', self.audit_file.read_text())

    def test_recent_events_are_seeded_from_files_once_then_served_from_memory(self):
        self.audit_file.write_text(json.dumps({'time': 't', 'event': 'old.event', 'client_ip': '', 'details': {}}) + '\n')
        server_logs.record('new.event', '192.0.2.4')
        self.assertEqual([e['event'] for e in server_logs.recent_events()], ['old.event', 'new.event'])
        server_logs.record('newer.event', '192.0.2.4')
        with patch.object(server_logs, '_file_entries', side_effect=AssertionError('files re-read')):
            events = server_logs.recent_events(2)
            self.assertEqual([e['event'] for e in events], ['new.event', 'newer.event'])
            self.assertEqual(server_logs.logs(5)['events'][-1]['event'], 'newer.event')
        server_logs.flush()
        self.assertEqual(len(self.audit_file.read_text().splitlines()), 3)

    def test_many_threads_lose_no_events(self):
        threads = [threading.Thread(target=lambda n=n: [server_logs.record('t.event', '192.0.2.4', outcome=f'{n}-{i}')
                                                        for i in range(50)]) for n in range(8)]
        for thread in threads: thread.start()
        for thread in threads: thread.join()
        server_logs.flush()
        lines = self.audit_file.read_text().splitlines()
        self.assertEqual(len(lines), 400)
        self.assertEqual(len(server_logs.recent_events(500)), 400)

    def test_exit_flushes_queued_events(self):
        import subprocess
        import sys
        code = ('import sys, pathlib, server_logs; '
                'server_logs.AUDIT_FILE = pathlib.Path(sys.argv[1]); server_logs.FLUSH_SECONDS = 60; '
                'server_logs.record("exit.event", "192.0.2.4")')
        subprocess.run([sys.executable, '-c', code, str(self.audit_file)], check=True, timeout=20,
                       cwd=Path(server_logs.__file__).parent)
        self.assertIn('exit.event', self.audit_file.read_text())


if __name__ == '__main__':
    unittest.main()
