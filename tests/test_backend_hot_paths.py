"""Phase S2: cheaper hot paths that keep the same behaviour."""
import os
import sqlite3
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

import app_db
import lan_host
import local_ai


class DatabaseConnectionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.path = Path(self.temp.name) / 'private' / 'platform.sqlite3'
        self.patch = patch.object(app_db, 'DB_PATH', self.path)
        self.patch.start()
        app_db.init()

    def tearDown(self):
        self.patch.stop()
        self.temp.cleanup()

    def test_one_time_setup_runs_once_per_database(self):
        with patch.object(app_db.os, 'chmod') as chmod:
            for _ in range(5):
                with app_db._connect() as db:
                    db.execute('SELECT 1')
        chmod.assert_not_called()
        self.assertEqual(self.path.stat().st_mode & 0o777, 0o600)
        with app_db._connect() as db:
            self.assertEqual(db.execute('PRAGMA journal_mode').fetchone()[0], 'wal')
            self.assertEqual(db.execute('PRAGMA foreign_keys').fetchone()[0], 1)

    def test_a_deleted_database_is_prepared_again_with_private_mode(self):
        for suffix in ('', '-wal', '-shm'):
            Path(str(self.path) + suffix).unlink(missing_ok=True)
        with app_db._connect() as db:
            db.execute('CREATE TABLE IF NOT EXISTS t(x)')
        self.assertEqual(self.path.stat().st_mode & 0o777, 0o600)

    def test_connections_work_from_many_threads(self):
        errors = []

        def work():
            try:
                for _ in range(20):
                    app_db.create_conversation('a' * 32)
            except (sqlite3.Error, OSError) as exc:
                errors.append(exc)

        threads = [threading.Thread(target=work) for _ in range(6)]
        for thread in threads: thread.start()
        for thread in threads: thread.join()
        self.assertEqual(errors, [])
        self.assertEqual(len(app_db.list_conversations('a' * 32, limit=500)), 120)

    def test_ready_does_not_count_rows(self):
        with patch.object(app_db, '_health_uncached', side_effect=AssertionError('counted rows')):
            self.assertEqual(app_db.ready(), {'state': 'healthy'})

    def test_health_counts_are_cached_briefly(self):
        first = app_db.health()
        app_db.create_conversation('b' * 32)
        self.assertEqual(app_db.health()['conversations'], first['conversations'])
        with patch.object(app_db, 'HEALTH_COUNTS_TTL', 0):
            self.assertEqual(app_db.health()['conversations'], first['conversations'] + 1)

    def test_unavailable_database_is_reported_not_cached(self):
        with patch.object(app_db, '_connect', side_effect=sqlite3.OperationalError('locked')):
            with patch.object(app_db, 'HEALTH_COUNTS_TTL', 0):
                self.assertEqual(app_db.health()['state'], 'unavailable')
            self.assertEqual(app_db.ready()['state'], 'unavailable')


class LocalModelProbeTests(unittest.TestCase):
    def setUp(self):
        local_ai._forget_probe()
        self.addCleanup(local_ai._forget_probe)

    def test_runtime_probe_is_reused_until_something_changes(self):
        with patch.object(local_ai, '_active_model_id', return_value='m'), \
                patch.object(local_ai, '_pid', return_value=123) as pid, \
                patch.object(local_ai, '_health', return_value=True) as health:
            self.assertEqual(local_ai._runtime_probe(), (123, True))
            self.assertEqual(local_ai._runtime_probe(), (123, True))
            self.assertEqual((pid.call_count, health.call_count), (1, 1))
            local_ai._forget_probe()
            local_ai._runtime_probe()
            self.assertEqual(pid.call_count, 2)

    def test_a_load_state_change_probes_again(self):
        with patch.object(local_ai, '_active_model_id', return_value='m'), \
                patch.object(local_ai, '_pid', return_value=None) as pid:
            local_ai._runtime_probe()
            with local_ai._load_state_lock:
                local_ai._load_state['updatedAt'] = (local_ai._load_state.get('updatedAt') or 0) + 1
            local_ai._runtime_probe()
            self.assertEqual(pid.call_count, 2)

    def test_logs_read_only_the_end_of_a_large_file(self):
        with tempfile.TemporaryDirectory() as temp:
            log = Path(temp) / 'local-ai.log'
            log.write_text('old line\n' * 50000 + ''.join(f'line {n}\n' for n in range(100)))
            with patch.object(local_ai, 'LOG_FILE', log):
                lines = local_ai.logs()['lines']
        self.assertEqual(len(lines), 80)
        self.assertEqual(lines[-1], 'line 99')


class SupervisorRestartTests(unittest.TestCase):
    def test_busy_server_that_answers_liveness_gets_twice_the_probes(self):
        self.assertFalse(lan_host.restart_allowed(5, alive=True, threshold=5))
        self.assertTrue(lan_host.restart_allowed(10, alive=True, threshold=5))
        self.assertTrue(lan_host.restart_allowed(5, alive=False, threshold=5))

    def test_default_threshold_and_timeout(self):
        if 'MYFOREVER_HEALTH_FAILURE_THRESHOLD' not in os.environ:
            self.assertEqual(lan_host.HEALTH_FAILURE_THRESHOLD, 5)
        self.assertEqual(lan_host.READINESS_TIMEOUT_SECONDS, 5)

    def test_liveness_without_a_valid_password_file_is_false(self):
        with tempfile.TemporaryDirectory() as temp:
            self.assertFalse(lan_host.server_alive(Path(temp) / 'missing'))


if __name__ == '__main__':
    unittest.main()


class CompressionTests(unittest.TestCase):
    def setUp(self):
        import base64
        from http.server import ThreadingHTTPServer
        import server
        self.server_module = server
        self.http = server.MyForeverHTTPServer(('127.0.0.1', 0), server.FileHandler)
        self.http.password = 'unit-test-password'
        self.thread = threading.Thread(target=self.http.serve_forever, daemon=True)
        self.thread.start()
        self.auth = 'Basic ' + base64.b64encode(b'admin:unit-test-password').decode()

    def tearDown(self):
        self.http.shutdown()
        self.http.server_close()

    def get(self, path, encoding=None):
        import http.client
        conn = http.client.HTTPConnection('127.0.0.1', self.http.server_port, timeout=5)
        headers = {'Authorization': self.auth}
        if encoding is not None:
            headers['Accept-Encoding'] = encoding
        conn.request('GET', path, headers=headers)
        response = conn.getresponse()
        body = response.read()
        conn.close()
        return response, body

    def test_large_json_is_gzipped_only_when_accepted(self):
        import gzip
        import json
        from unittest import mock
        import server_logs
        # A fixed payload well over GZIP_MIN_BYTES: the machine's own activity log may be nearly empty (fresh CI runner).
        events = [{'time': '2026-01-01T00:00:00+00:00', 'event': 'test.event', 'details': {'n': i, 'pad': 'x' * 40}}
                  for i in range(40)]
        patcher = mock.patch.object(server_logs, 'recent_events', return_value=events)
        patcher.start()
        self.addCleanup(patcher.stop)
        response, body = self.get('/api/logs?limit=5', 'gzip, deflate, br')
        self.assertEqual(response.getheader('Content-Encoding'), 'gzip')
        self.assertEqual(response.getheader('Vary'), 'Accept-Encoding')
        self.assertEqual(int(response.getheader('Content-Length')), len(body))
        self.assertIn('events', json.loads(gzip.decompress(body)))
        plain, plain_body = self.get('/api/logs?limit=5')
        self.assertIsNone(plain.getheader('Content-Encoding'))
        self.assertIn('events', json.loads(plain_body))
        refused, _ = self.get('/api/logs?limit=5', 'gzip;q=0')
        self.assertIsNone(refused.getheader('Content-Encoding'))

    def test_small_replies_are_not_compressed(self):
        response, body = self.get('/api/health/live', 'gzip')
        self.assertIsNone(response.getheader('Content-Encoding'))
        self.assertIn(b'alive', body)

    def test_compressed_build_assets_are_cached_by_file_version(self):
        data = b'x' * 5000
        first = self.server_module._gzipped(data, ('/a.js', 1, 5000))
        with patch.object(self.server_module.gzip, 'compress', side_effect=AssertionError('compressed twice')):
            self.assertEqual(self.server_module._gzipped(data, ('/a.js', 1, 5000)), first)
        changed = self.server_module._gzipped(b'y' * 5000, ('/a.js', 2, 5000))
        self.assertNotEqual(changed, first)

    def test_server_settings(self):
        self.assertEqual(self.http.request_queue_size, 64)
        self.assertEqual(self.server_module.FileHandler.timeout, 60)
