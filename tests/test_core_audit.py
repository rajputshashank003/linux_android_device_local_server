"""Regression tests for the backend core and security audit (server, chat, LAN, logs, DB)."""
import base64
import contextlib
import hashlib
import importlib
import io
import json
import os
import socket
import struct
import tempfile
import time
import threading
import unittest
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import app_db
import chat
import db_explorer
import frontend_serving
import health
import lan_access
import lan_host
import mdns_advertise
import server
import server_logs
from server import FileHandler

PASSWORD = 'unit-test-password'
TOKEN = 'Basic ' + base64.b64encode(f'admin:{PASSWORD}'.encode()).decode()


def start_http(handler=FileHandler, password=PASSWORD):
    http = ThreadingHTTPServer(('127.0.0.1', 0), handler)
    http.password = password
    thread = threading.Thread(target=http.serve_forever, daemon=True)
    thread.start()
    return http, thread


def stop_http(http, thread):
    http.shutdown()
    http.server_close()
    thread.join(timeout=3)


class ServerCase(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        base = Path(self.temp.name).resolve()  # macOS /var is a symlink; server.ROOT is always resolved.
        self.shared = base / 'shared'
        self.shared.mkdir()
        self.patches = [patch.object(server, 'ROOT', self.shared),
                        patch.object(app_db, 'DB_PATH', base / 'private' / 'platform.sqlite3'),
                        patch.object(server_logs, 'LOG_DIR', base / 'logs'),
                        patch.object(server_logs, 'AUDIT_FILE', base / 'logs' / 'activity.log')]
        for item in self.patches:
            item.start()
        app_db.init()
        self.http, self.thread = start_http()
        self.base = f'http://127.0.0.1:{self.http.server_port}'

    def tearDown(self):
        stop_http(self.http, self.thread)
        for item in reversed(self.patches):
            item.stop()
        self.temp.cleanup()

    def call(self, path, method='GET', body=None, headers=None, raw=None):
        all_headers = {'Authorization': TOKEN, 'Content-Type': 'application/json', **(headers or {})}
        data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
        try:
            with urlopen(Request(self.base + path, data=data, method=method, headers=all_headers), timeout=10) as response:
                return response.status, response.read()
        except HTTPError as error:
            return error.code, error.read()


class PathValidationTests(ServerCase):
    def test_non_string_paths_and_names_are_rejected_not_crashed(self):
        self.assertIsNone(server.safe_path(5))
        self.assertIsNone(server.safe_path(['a']))
        self.assertFalse(server.safe_leaf(['a']))
        self.assertFalse(server.safe_leaf(7))
        (self.shared / 'a.txt').write_text('x')
        status, body = self.call('/api/rename', 'POST', {'path': 'a.txt', 'name': ['b']})
        self.assertEqual(status, 400)
        status, _ = self.call('/api/delete', 'POST', {'path': 12})
        self.assertEqual(status, 404)
        status, _ = self.call('/api/move', 'POST', {'path': {'x': 1}, 'destination': ''})
        self.assertEqual(status, 400)
        self.assertTrue((self.shared / 'a.txt').exists())


class RangeTests(ServerCase):
    def test_suffix_range_on_empty_file_is_unsatisfiable(self):
        self.assertIsNone(FileHandler.parse_range('bytes=-5', 0))
        (self.shared / 'empty.txt').write_bytes(b'')
        status, _ = self.call('/download?path=empty.txt', headers={'Range': 'bytes=-5'})
        self.assertEqual(status, 416)

    def test_suffix_range_still_works_on_non_empty_file(self):
        self.assertEqual(FileHandler.parse_range('bytes=-5', 10), (5, 9))


class ZipFailureTests(ServerCase):
    def test_zip_failure_before_headers_returns_500(self):
        (self.shared / 'folder').mkdir()
        (self.shared / 'folder' / 'a.txt').write_text('x')
        with patch.object(zipfile.ZipFile, 'write', side_effect=PermissionError('denied')):
            status, body = self.call('/zip?path=folder')
        self.assertEqual(status, 500)
        self.assertNotIn(b'denied', body)


class UnexpectedErrorTests(ServerCase):
    def test_unhandled_handler_exception_returns_generic_500(self):
        with patch.object(server_logs, 'logs', side_effect=KeyError('/secret/internal/path')), \
                contextlib.redirect_stdout(io.StringIO()):
            status, body = self.call('/api/logs')
        self.assertEqual(status, 500)
        self.assertEqual(json.loads(body), {'error': 'Internal server error'})
        self.assertNotIn(b'secret', body)


class ListingTests(ServerCase):
    def test_one_unreadable_item_does_not_fail_the_whole_listing(self):
        (self.shared / 'good.txt').write_text('x')
        (self.shared / 'gone.txt').write_text('x')
        real = server.metadata

        def flaky(path):
            if path.name == 'gone.txt':
                raise FileNotFoundError(path)
            return real(path)

        with patch.object(server, 'metadata', side_effect=flaky):
            status, body = self.call('/api/list?path=')
        self.assertEqual(status, 200)
        self.assertEqual([item['name'] for item in json.loads(body)['items']], ['good.txt'])


class ClipboardUnicodeTests(ServerCase):
    def test_lone_surrogate_is_bad_request_not_too_large(self):
        status, body = self.call('/api/clipboard', 'PUT', raw=b'{"text":"\\ud800"}')
        self.assertEqual(status, 400)
        self.assertNotIn(b'codec', body)


class LogSanitizingTests(unittest.TestCase):
    def test_control_characters_in_route_are_not_logged(self):
        handler = FileHandler.__new__(FileHandler)
        handler.path = '/api/\x1b[31mred\x07'
        handler.command = 'GET'
        handler.client_address = ('127.0.0.1', 1)
        handler.headers = {}
        handler._audit_status = 404
        handler._request_started = 0
        recorded = []
        out = io.StringIO()
        with patch.object(server_logs, 'record', side_effect=lambda *a, **k: recorded.append(k)), \
                contextlib.redirect_stdout(out):
            handler.log_message('%s', 'x')
        self.assertNotIn('\x1b', out.getvalue())
        self.assertNotIn('\x07', out.getvalue())
        self.assertNotIn('\x1b', recorded[0]['route'])

    def test_unparseable_path_does_not_break_logging(self):
        handler = FileHandler.__new__(FileHandler)
        handler.path = '//[bad'
        handler.command = 'GET'
        handler.client_address = ('127.0.0.1', 1)
        handler.headers = {}
        handler._audit_status = 400
        handler._request_started = 0
        with patch.object(server_logs, 'record'), contextlib.redirect_stdout(io.StringIO()) as out:
            handler.log_message('%s', 'x')
        self.assertIn('[invalid]', out.getvalue())


class StartupTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.base = Path(self.temp.name)

    def tearDown(self):
        self.temp.cleanup()

    def test_symlink_storage_root_is_refused_before_mkdir(self):
        link = self.base / 'shared'
        link.symlink_to(self.base / 'missing-target')
        with self.assertRaises(SystemExit) as raised:
            server.prepare_storage_root(link)
        self.assertIn('symbolic-link', str(raised.exception))

    def test_uncreatable_storage_root_exits_with_a_message(self):
        with patch.object(Path, 'mkdir', side_effect=PermissionError(13, 'Permission denied')):
            with self.assertRaises(SystemExit) as raised:
                server.prepare_storage_root(self.base / 'shared')
        self.assertIn('Could not create the shared storage folder', str(raised.exception))

    def test_read_only_storage_root_starts_with_a_warning(self):
        root = self.base / 'shared'
        root.mkdir()
        with patch.object(os, 'access', return_value=False), contextlib.redirect_stdout(io.StringIO()) as out:
            server.prepare_storage_root(root)
        self.assertIn('read-only', out.getvalue())

    def run_main(self, env, dist):
        out = io.StringIO()
        with patch.dict(os.environ, env, clear=False), \
                patch('sys.argv', ['server.py', '--host', '127.0.0.1', '--port', '8999']), \
                patch.object(server, 'prepare_storage_root'), \
                patch.object(app_db, 'init'), \
                patch.object(frontend_serving, 'DIST_DIR', dist), \
                patch.object(server, 'ThreadingHTTPServer', side_effect=OSError('bind refused')), \
                contextlib.redirect_stdout(out):
            with self.assertRaises(SystemExit) as raised:
                server.main()
            remaining = os.environ.get('TERMUX_SERVER_PASSWORD')
        return raised.exception, out.getvalue(), remaining

    def test_env_password_is_scrubbed_and_missing_build_is_reported_once(self):
        os.environ.pop('MYFOREVER_FRONTEND', None)
        env = {'TERMUX_SERVER_PASSWORD': 'pw-not-for-children'}
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop('MYFOREVER_REACT_PAGES', None)
            os.environ.pop('MYFOREVER_FRONTEND', None)
            exc, out, remaining = self.run_main(env, self.base / 'no-dist')
        self.assertIn('Could not bind', str(exc))
        self.assertIsNone(remaining)
        self.assertEqual(out.count('scripts/build_client.sh'), 1)
        self.assertIn('pkg install nodejs', out)
        self.assertNotIn('pw-not-for-children', out)

    def test_bad_password_file_exits_cleanly(self):
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop('TERMUX_SERVER_PASSWORD', None)
            exc, _, _ = self.run_main({'TERMUX_SERVER_PASSWORD_FILE': str(self.base / 'nope')}, self.base)
        self.assertIn('password file is unavailable', str(exc))


class MissingBuildNoticeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.dist = Path(self.temp.name)

    def tearDown(self):
        self.temp.cleanup()

    def build(self):
        (self.dist / '.vite').mkdir()
        manifest = {'index.html': {'file': 'static/a.js'}, 'admin.html': {'file': 'static/b.js'}}
        (self.dist / '.vite' / 'manifest.json').write_text(json.dumps(manifest))
        (self.dist / 'index.html').write_text('<div></div>')
        (self.dist / 'admin.html').write_text('<div></div>')

    def test_missing_build_with_react_selected_returns_hint(self):
        notice = frontend_serving.missing_build_notice({}, self.dist)
        self.assertIn('classic interface', notice)
        self.assertIn('bash scripts/build_client.sh', notice)

    def test_legacy_or_built_returns_none(self):
        self.assertIsNone(frontend_serving.missing_build_notice({'MYFOREVER_FRONTEND': 'legacy'}, self.dist))
        self.assertIsNone(frontend_serving.missing_build_notice({'MYFOREVER_REACT_PAGES': ''}, self.dist))
        self.build()
        self.assertIsNone(frontend_serving.missing_build_notice({}, self.dist))

    def test_partial_build_is_reported(self):
        self.build()
        (self.dist / 'admin.html').unlink()
        self.assertIsNotNone(frontend_serving.missing_build_notice({'MYFOREVER_REACT_PAGES': 'admin'}, self.dist))
        self.assertIsNone(frontend_serving.missing_build_notice({'MYFOREVER_REACT_PAGES': 'landing'}, self.dist))


def ws_frame(opcode, payload):
    mask = b'\x01\x02\x03\x04'
    masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
    return bytes((0x80 | opcode, 0x80 | len(payload))) + mask + masked


def ws_read(sock):
    head = sock.recv(2)
    size = head[1] & 127
    if size == 126:
        size = struct.unpack('!H', sock.recv(2))[0]
    data = b''
    while len(data) < size:
        data += sock.recv(size - len(data))
    return head[0] & 15, data


def ws_connect(port, host_header):
    sock = socket.create_connection(('127.0.0.1', port), timeout=5)
    key = base64.b64encode(os.urandom(16)).decode()
    sock.sendall((f'GET /ws/chat HTTP/1.1\r\nHost: {host_header}\r\nOrigin: http://{host_header}\r\n'
                  f'Authorization: {TOKEN}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
                  f'Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n').encode())
    response = b''
    while b'\r\n\r\n' not in response:
        chunk = sock.recv(1)
        if not chunk:
            break
        response += chunk
    return sock, response


class ChatTests(unittest.TestCase):
    def setUp(self):
        self.http, self.thread = start_http()
        self.port = self.http.server_port

    def tearDown(self):
        stop_http(self.http, self.thread)

    def test_unsolicited_pong_does_not_disconnect(self):
        sock, response = ws_connect(self.port, f'127.0.0.1:{self.port}')
        try:
            self.assertIn(b'101', response.split(b'\r\n')[0])
            self.assertEqual(json.loads(ws_read(sock)[1])['type'], 'init')
            sock.sendall(ws_frame(10, b''))
            sock.sendall(ws_frame(1, json.dumps({'type': 'join', 'username': 'Tester'}).encode()))
            opcode, payload = ws_read(sock)
            self.assertEqual(opcode, 1)
            self.assertEqual(json.loads(payload)['type'], 'presence')
        finally:
            sock.close()

    def test_deeply_nested_json_is_rejected_without_disconnect(self):
        sock, _ = ws_connect(self.port, f'127.0.0.1:{self.port}')
        try:
            ws_read(sock)
            with patch.object(chat.json, 'loads', side_effect=RecursionError):
                sock.sendall(ws_frame(1, b'[[[]]]'))
                opcode, payload = ws_read(sock)
            self.assertEqual(json.loads(payload)['type'], 'error')
        finally:
            sock.close()


class ChatKeepaliveTests(unittest.TestCase):
    def setUp(self):
        self.http, self.thread = start_http()
        self.port = self.http.server_port

    def tearDown(self):
        stop_http(self.http, self.thread)

    def test_server_pings_idle_clients_so_proxies_keep_the_socket(self):
        with patch.object(chat, 'PING_INTERVAL', 0.2):
            sock, _ = ws_connect(self.port, f'127.0.0.1:{self.port}')
        try:
            ws_read(sock)
            sock.settimeout(3)
            opcode, _payload = ws_read(sock)
            self.assertEqual(opcode, 9)
        finally:
            sock.close()

    def test_silent_peer_is_dropped_after_the_dead_timeout(self):
        with patch.object(chat, 'PING_INTERVAL', 60), patch.object(chat, 'DEAD_AFTER', 0.3), \
                patch.object(chat, 'SEND_TIMEOUT', 0.1):
            sock, _ = ws_connect(self.port, f'127.0.0.1:{self.port}')
            try:
                ws_read(sock)
                deadline = time.monotonic() + 3
                while chat.HUB.clients and time.monotonic() < deadline:
                    time.sleep(0.05)
                self.assertEqual(len(chat.HUB.clients), 0)
            finally:
                sock.close()

    def test_masked_payloads_of_every_length_are_decoded(self):
        sock, _ = ws_connect(self.port, f'127.0.0.1:{self.port}')
        try:
            ws_read(sock)
            sock.sendall(ws_frame(1, json.dumps({'type': 'join', 'username': 'Tester'}).encode()))
            self.assertEqual(json.loads(ws_read(sock)[1])['type'], 'presence')
            with patch.object(chat, 'RATE_COUNT', 100):
                for text in ('a', 'ab', 'abc', 'abcd', 'abcde', 'héllo wörld ✓', 'x' * 80):
                    with self.subTest(text=text):
                        sock.sendall(ws_frame(1, json.dumps({'type': 'message', 'text': text}).encode()))
                        message = json.loads(ws_read(sock)[1])
                        self.assertEqual((message['type'], message['text']), ('message', text))
        finally:
            sock.close()


class ChatTextTests(unittest.TestCase):
    def send(self, text):
        hub = chat.Hub()
        sent = []
        class Client:
            name, client_ip = 'Tester', '127.0.0.1'

            def __init__(self):
                self.times = []

            def send_json(self, obj):
                sent.append(obj)

            def send_frame(self, opcode, payload):
                sent.append(json.loads(payload))

            def close_socket(self):
                pass

        client = Client()
        hub.clients.add(client)
        with patch.object(server_logs, 'record'):
            hub.message(client, text)
        return sent[-1]

    def test_newlines_are_kept_and_control_characters_dropped(self):
        item = self.send('  line one\r\nline\x07 two\rthree\tend \n ')
        self.assertEqual(item['type'], 'message')
        self.assertEqual(item['text'], 'line one\nline two\nthree end')

    def test_whitespace_only_and_over_limit_are_rejected(self):
        self.assertEqual(self.send(' \n\r\n ')['type'], 'error')
        self.assertEqual(self.send('a' * 501)['type'], 'error')


class HostingDeleteRouteTests(ServerCase):
    def test_unknown_app_delete_is_404_and_real_delete_is_200(self):
        import hosting
        with patch.object(hosting, 'delete_application', return_value=False):
            status, body = self.call('/api/hosting/apps/missing1', 'POST', {'action': 'delete', 'confirm': 'missing1'})
        self.assertEqual(status, 404)
        self.assertEqual(json.loads(body), {'error': 'Deployment not found'})
        with patch.object(hosting, 'delete_application', return_value=True):
            status, body = self.call('/api/hosting/apps/app1', 'POST', {'action': 'delete', 'confirm': 'app1'})
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body), {'deleted': True})


class LanProxyTests(unittest.TestCase):
    def setUp(self):
        self.backend, self.backend_thread = start_http()
        self.upstream = patch.object(lan_access, 'UPSTREAM', ('127.0.0.1', self.backend.server_port))
        self.upstream.start()
        self.proxy, self.proxy_thread = start_http(lan_access.ProxyHandler)
        self.port = self.proxy.server_port

    def tearDown(self):
        stop_http(self.proxy, self.proxy_thread)
        self.upstream.stop()
        stop_http(self.backend, self.backend_thread)

    def test_same_origin_mutation_through_proxy_is_not_rejected(self):
        # Browser at http://127.0.0.1:<proxy>; the backend must see the same Host.
        origin = f'http://127.0.0.1:{self.port}'
        request = Request(origin + '/api/clipboard', data=b'not json', method='PUT',
                          headers={'Authorization': TOKEN, 'Origin': origin, 'Sec-Fetch-Site': 'same-origin'})
        with self.assertRaises(HTTPError) as raised:
            urlopen(request, timeout=10)
        self.assertEqual(raised.exception.code, 400)  # Reached validation, not the 403 origin check.

    def test_chunked_request_body_is_refused(self):
        conn = socket.create_connection(('127.0.0.1', self.port), timeout=5)
        try:
            conn.sendall(b'POST /api/delete HTTP/1.1\r\nHost: x\r\nTransfer-Encoding: chunked\r\n\r\n0\r\n\r\n')
            self.assertIn(b' 411 ', conn.recv(200))
        finally:
            conn.close()

    def test_backend_error_text_is_not_exposed(self):
        with patch.object(lan_access, 'UPSTREAM', ('127.0.0.1', 9)):
            with self.assertRaises(HTTPError) as raised:
                urlopen(f'http://127.0.0.1:{self.port}/', timeout=10)
        self.assertEqual(raised.exception.code, 502)
        self.assertNotIn(b'Errno', raised.exception.read())

    def test_websocket_upgrade_is_tunnelled(self):
        sock, response = ws_connect(self.port, f'127.0.0.1:{self.port}')
        try:
            self.assertIn(b'101', response.split(b'\r\n')[0])
            self.assertEqual(json.loads(ws_read(sock)[1])['type'], 'init')
        finally:
            sock.close()


class LanHostTests(unittest.TestCase):
    def test_public_probe_has_no_personal_default(self):
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop('MYFOREVER_PUBLIC_URL', None)
            module = importlib.reload(lan_host)
            self.assertIsNone(module.PUBLIC_PROBE_URL)
        importlib.reload(lan_host)

    def test_proxy_check_accepts_public_landing_status(self):
        class Landing(BaseHTTPRequestHandler):
            server_version = 'TermuxLANProxy/1.0'

            def do_GET(self):
                self.send_response(200)
                self.send_header('Content-Length', '0')
                self.end_headers()

            def log_message(self, *args):
                pass

        http, thread = start_http(Landing)
        try:
            real = lan_host.http.client.HTTPConnection
            with patch.object(lan_host.http.client, 'HTTPConnection',
                              side_effect=lambda host, port, timeout: real(host, http.server_port, timeout=timeout)):
                self.assertEqual(lan_host.proxy_response('127.0.0.1'), 200)
        finally:
            stop_http(http, thread)


class MdnsTests(unittest.TestCase):
    def test_runt_datagram_does_not_crash_the_responder(self):
        for packet in (b'', b'\x00', b'\x00\x00\x84'):
            self.assertIsNone(mdns_advertise.conflicting_address(packet, '192.168.1.2'))
            self.assertFalse(mdns_advertise.should_yield_name(packet, '192.168.1.2'))


class DatabaseExplorerTests(unittest.TestCase):
    def test_connections_are_closed_after_each_call(self):
        with tempfile.TemporaryDirectory() as temp, \
                patch.object(app_db, 'DB_PATH', Path(temp) / 'platform.sqlite3'):
            app_db.init()
            opened = []
            real = db_explorer.sqlite3.connect

            def tracking(*args, **kwargs):
                conn = real(*args, **kwargs)
                opened.append(conn)
                return conn

            with patch.object(db_explorer.sqlite3, 'connect', side_effect=tracking):
                db_explorer.overview()
                db_explorer.table('conversations')
            self.assertEqual(len(opened), 2)
            for conn in opened:
                with self.assertRaises(Exception):
                    conn.execute('SELECT 1')


class HealthAndLogsTests(unittest.TestCase):
    def test_storage_details_survive_unreadable_model_directory(self):
        with tempfile.TemporaryDirectory() as temp:
            model_root = Path(temp)
            fake_ai = SimpleNamespace(MODELS={}, MODEL_ROOT=model_root, _paths=lambda m: None)
            real = health.shutil.disk_usage

            def usage(path):
                if Path(path) == model_root:
                    raise PermissionError('denied')
                return real(path)

            with patch.object(health.shutil, 'disk_usage', side_effect=usage):
                storage = health._storage_details(Path(temp), fake_ai)
        self.assertIsNone(storage['modelDirectoryFreeBytes'])

    def test_logs_survive_unwritable_log_directory(self):
        with patch.object(server_logs, '_private_dir', side_effect=PermissionError('read-only')):
            result = server_logs.logs(5)
        self.assertIn('events', result)


if __name__ == '__main__':
    unittest.main()
