"""Regression tests for the backend feature-module audit (terminal, hosting, local AI, RAG, agent)."""
import base64
import fcntl
import json
import os
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from collections import deque
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import MagicMock, patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from server import FileHandler

import agent
import app_db
import dev_terminal
import direct_host
import hosting
import local_ai
import rag


# --------------------------------------------------------------------------- dev terminal helpers

class FakeSession:
    """Just enough of dev_terminal.Session for websocket(): output buffer + controller lease."""

    def __init__(self):
        self.id = 'S' * 32
        self.owner = 'admin'
        self.lock = threading.Lock()
        self.buffer = bytearray()
        self.sequence = 0
        self.closed = False
        self.controller = None
        self.inputs = []
        self.modes = {}
        self.wake_r = -1  # no wake pipe: the loop falls back to its one-second select timeout

    def emit(self, data, close=False):
        with self.lock:
            self.buffer.extend(data)
            self.sequence += len(data)
            if close:
                self.closed = True

    def attach(self, takeover=False):
        self.controller = 'token'
        return self.controller

    def was_replaced(self, token):
        return False

    def is_controller(self, token):
        return self.controller == token

    def touch_controller(self, token):
        return self.controller == token

    def detach(self, token):
        self.controller = None

    def snapshot(self, cursor):
        with self.lock:
            cursor = max(0, min(int(cursor), self.sequence))
            return bytes(self.buffer[cursor:]), self.sequence, 0

    def replay(self, cursor):
        data, end, base = self.snapshot(cursor)
        return data, end, end - len(data), False

    def drain_wake(self):
        pass

    def state(self):
        return {'id': self.id, 'state': 'exited' if self.closed else 'running', 'sequence': self.sequence}

    def write(self, data):
        self.inputs.append(data)
        return True

    def resize(self, rows, cols):
        return True


class FakeWsHandler:
    def __init__(self, sock):
        self.connection = sock
        self.wfile = sock.makefile('wb')
        self.command = 'GET'
        self.client_address = ('127.0.0.1', 1)
        self.protocol_version = 'HTTP/1.0'
        self.close_connection = False
        self.headers = {
            'Origin': 'http://127.0.0.1:9', 'Host': '127.0.0.1:9', 'Upgrade': 'websocket', 'Connection': 'Upgrade',
            'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': base64.b64encode(os.urandom(16)).decode(),
            'Sec-WebSocket-Protocol': 'myforever-dev-v1, ticket.' + 'T' * 43,
        }
        self.replies = []

    def send_response(self, code, message=''):
        self.wfile.write(f'HTTP/1.1 {code} {message}\r\n'.encode())

    def send_header(self, name, value):
        self.wfile.write(f'{name}: {value}\r\n'.encode())

    def end_headers(self):
        self.wfile.write(b'\r\n')

    def reply(self, code, body=b''):
        self.replies.append(code)


def client_frame(opcode, payload):
    mask = os.urandom(4)
    return bytes((0x80 | opcode, 0x80 | len(payload))) + mask + bytes(v ^ mask[i % 4] for i, v in enumerate(payload))


class WsClient:
    def __init__(self, sock):
        self.sock = sock
        self.data = bytearray()

    def _fill(self, size, deadline):
        while len(self.data) < size:
            self.sock.settimeout(max(0.01, deadline - time.monotonic()))
            try:
                chunk = self.sock.recv(65536)
            except socket.timeout:
                raise TimeoutError
            if not chunk:
                raise EOFError
            self.data.extend(chunk)

    def headers(self, timeout=5):
        deadline = time.monotonic() + timeout
        while b'\r\n\r\n' not in self.data:
            self._fill(len(self.data) + 1, deadline)
        head, _, rest = bytes(self.data).partition(b'\r\n\r\n')
        self.data = bytearray(rest)
        return head

    def frame(self, timeout=5):
        deadline = time.monotonic() + timeout
        self._fill(2, deadline)
        size = self.data[1] & 127
        offset = 2
        if size == 126:
            self._fill(4, deadline)
            size = struct.unpack('!H', self.data[2:4])[0]
            offset = 4
        elif size == 127:
            self._fill(10, deadline)
            size = struct.unpack('!Q', self.data[2:10])[0]
            offset = 10
        self._fill(offset + size, deadline)
        opcode = self.data[0] & 15
        payload = bytes(self.data[offset:offset + size])
        del self.data[:offset + size]
        return opcode, payload


class TerminalWebSocketAuditTests(unittest.TestCase):
    def start(self, session):
        server_sock, client_sock = socket.socketpair()
        self.addCleanup(server_sock.close)
        self.addCleanup(client_sock.close)
        handler = FakeWsHandler(server_sock)
        claim = ('admin', session.id, 'connect', 'http://127.0.0.1:9', time.monotonic() + 30)
        patches = [patch.object(dev_terminal.MANAGER.tickets, 'consume', return_value=claim),
                   patch.object(dev_terminal.MANAGER, 'get', return_value=session),
                   patch.object(dev_terminal.server_logs, 'record')]
        for item in patches:
            item.start()
            self.addCleanup(item.stop)
        thread = threading.Thread(target=dev_terminal.websocket, args=(handler,), daemon=True)
        thread.start()
        client = WsClient(client_sock)
        self.assertIn(b'101', client.headers())
        opcode, payload = client.frame()
        self.assertEqual(json.loads(payload)['type'], 'ready')
        client_sock.sendall(client_frame(1, json.dumps({'type': 'attach', 'cursor': 0}).encode()))
        while True:
            opcode, payload = client.frame()
            if opcode == 1 and json.loads(payload)['type'] == 'attached':
                break
        return thread, client, client_sock

    def test_final_output_and_normal_close_are_sent_when_the_shell_exits(self):
        """Regression: the loop stopped as soon as the shell exited, dropping its last output with no close frame."""
        session = FakeSession()
        thread, client, _ = self.start(session)
        session.emit(b'goodbye from the shell\r\n', close=True)
        output = bytearray()
        close_code = None
        while close_code is None:
            opcode, payload = client.frame()
            if opcode == 2:
                output.extend(payload[8:])
            elif opcode == 8:
                close_code = struct.unpack('!H', payload[:2])[0]
        self.assertIn(b'goodbye from the shell', bytes(output))
        self.assertEqual(close_code, 1000)
        thread.join(3)
        self.assertFalse(thread.is_alive())

    def test_a_frame_stalled_mid_read_closes_instead_of_desynchronising(self):
        """Regression: a partial frame that timed out was skipped and the next bytes parsed as a new frame header."""
        session = FakeSession()
        with patch.object(dev_terminal, 'FRAME_DEADLINE', 0.3):
            thread, client, client_sock = self.start(session)
            client_sock.sendall(b'\x81')  # first header byte only, then stall
            close_code = None
            deadline = time.monotonic() + 4
            while close_code is None and time.monotonic() < deadline:
                opcode, payload = client.frame(timeout=4)
                if opcode == 8:
                    close_code = struct.unpack('!H', payload[:2])[0]
            self.assertEqual(close_code, 1002)
            thread.join(3)
            self.assertFalse(thread.is_alive())
        session.closed = True


def bare_session(fd, pid=-1):
    session = object.__new__(dev_terminal.Session)
    session.id = 'x' * 32
    session.fd = fd
    session.pid = pid
    session.closed = False
    session.cleaned = False
    session.reaped = False
    session.exit_code = None
    session.attached = False
    session.controller = None
    session.lock = threading.RLock()
    session.buffer = bytearray()
    session.base = 0
    session.sequence = 0
    session.activity = 0.0
    session.pending = deque()
    session.pending_bytes = 0
    session.input_ready = threading.Condition(threading.Lock())
    session.writer = None
    session.modes = {}
    session.base_modes = {}
    session._mode_tail = b''
    session.wake_r = session.wake_w = -1
    return session


class TerminalSessionAuditTests(unittest.TestCase):
    def setUp(self):
        self.read_fd, self.write_fd = os.pipe()
        fcntl.fcntl(self.read_fd, fcntl.F_SETFL, fcntl.fcntl(self.read_fd, fcntl.F_GETFL) | os.O_NONBLOCK)

    def tearDown(self):
        for fd in (self.read_fd, self.write_fd):
            try:
                os.close(fd)
            except OSError:
                pass

    def test_transient_eagain_on_read_keeps_the_session_alive(self):
        """Regression: a spurious EAGAIN after select() ended the output pump and marked a healthy shell closed."""
        session = bare_session(self.read_fd, pid=999999)
        os.write(self.write_fd, b'x')  # keep select() readable; os.read is scripted below
        reads = [BlockingIOError(11, 'try again'), b'hello', b'']
        with patch.object(dev_terminal.os, 'read', side_effect=reads), \
                patch.object(dev_terminal.os, 'waitpid', side_effect=ChildProcessError):
            session._pump()
        self.assertEqual(bytes(session.buffer), b'hello')

    def test_terminate_waits_for_io_threads_before_closing_the_fd(self):
        """Regression: the fd was closed while the reader/writer could still use it, so a reused fd number got PTY I/O."""
        session = bare_session(self.read_fd, pid=999999)
        session.reaped = True
        session.reader = threading.Thread(target=session._pump, daemon=True)
        session.reader.start()
        time.sleep(0.05)
        alive_at_close = []
        real_close = os.close

        def recording_close(fd):
            alive_at_close.append(session.reader.is_alive())
            real_close(fd)

        with patch.object(dev_terminal.os, 'close', side_effect=recording_close):
            session.terminate()
        self.read_fd = -1  # closed by terminate
        self.assertEqual(alive_at_close, [False])
        self.assertEqual(session.fd, -1)

    def test_terminate_reaps_a_shell_that_ignores_hangup_and_term(self):
        """Regression: one WNOHANG wait right after SIGKILL usually missed the exit and left a zombie shell."""
        code = ('import signal,sys,time\n'
                'signal.signal(signal.SIGHUP,signal.SIG_IGN);signal.signal(signal.SIGTERM,signal.SIG_IGN)\n'
                'print("ready",flush=True);time.sleep(30)')
        proc = subprocess.Popen([sys.executable, '-c', code], stdout=subprocess.PIPE, start_new_session=True)
        self.addCleanup(proc.stdout.close)
        self.assertEqual(proc.stdout.readline().strip(), b'ready')
        session = bare_session(-1, pid=proc.pid)
        with patch.object(dev_terminal, 'session_processes', return_value=[]):
            session.terminate()
        self.assertTrue(session.reaped)
        with self.assertRaises(ChildProcessError):
            os.waitpid(proc.pid, os.WNOHANG)
        proc.returncode = -9  # already reaped by terminate()

    def test_shell_environment_drops_server_secrets(self):
        env = dev_terminal.shell_environment('/tmp', base={
            'PATH': '/bin', 'TERMUX_SERVER_PASSWORD': 'pw', 'TERMUX_SERVER_PASSWORD_FILE': '/x',
            'OPENROUTER_API_KEY': 'sk'})
        self.assertEqual(env['PATH'], '/bin')
        for key in ('TERMUX_SERVER_PASSWORD', 'TERMUX_SERVER_PASSWORD_FILE', 'OPENROUTER_API_KEY'):
            self.assertNotIn(key, env)
        self.assertEqual(env['PWD'], '/tmp')



# --------------------------------------------------------------------------- hosting

class HostingAuditBase(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        root = Path(self.temp.name)
        self.root = root
        for item in (patch.object(app_db, 'DB_PATH', root / 'db' / 'platform.sqlite3'),
                     patch.object(hosting, '_STATE', root / 'hosting'),
                     patch.object(hosting, '_LOGS', root / 'hosting' / 'logs'),
                     patch.object(hosting, '_SECRETS', root / 'hosting' / 'secrets'),
                     patch.object(hosting, '_SOURCES', root / 'hosting' / 'sources')):
            item.start()
            self.addCleanup(item.stop)
        self.addCleanup(self.temp.cleanup)
        app_db.init()
        hosting._dirs()

    def make_app(self, app_id, port, **extra):
        row = {'id': app_id, 'owner_id': hosting.OWNER, 'name': 'Audit', 'image_reference': 'test:unit',
               'runtime_alias': 'myf-' + app_id[:12], 'container_port': 8080, 'host_port': port, 'health_path': '/',
               'status': 'running', 'public': False, 'log_file': str(self.root / 'app.log')}
        row.update(extra)
        app_db.create_hosted_app(row)
        return app_db.get_hosted_app(app_id, hosting.OWNER)


class HostingLogAuditTests(HostingAuditBase):
    def test_corrupt_private_config_does_not_break_logging(self):
        """Regression: _redact_line re-read the private config outside its try, so a corrupt file raised out of
        _append_log and killed log-capture threads and deployment failure handling."""
        app_id = 'c' * 32
        (hosting._SECRETS / (app_id + '.json')).write_text('{not json', encoding='utf-8')
        hosting._append_log(app_id, 'still logged')
        self.assertIn('still logged', hosting._log_path(app_id).read_text(encoding='utf-8'))


class HostingProcessAuditTests(HostingAuditBase):
    def test_stop_survives_a_recovered_process_that_exits_before_the_signal(self):
        """Regression: ProcessLookupError escaped stop_application and left the app stuck in 'stopping'."""
        app_id = 'd' * 32
        self.make_app(app_id, 20001, process_pid=999999, process_start_ticks=1)
        with patch.object(hosting, '_owned_process_alive', return_value=True), \
                patch.object(hosting.os, 'kill', side_effect=ProcessLookupError), \
                patch.object(hosting, '_deployment_runtime_details', return_value={}):
            hosting.stop_application(app_id)
        self.assertEqual(app_db.get_hosted_app(app_id, hosting.OWNER)['status'], 'stopped')

    def test_stop_timeout_kills_the_whole_process_group(self):
        """Regression: the OCI SIGKILL fallback killed only the proot leader, leaving guest processes on the port."""
        app_id = 'e' * 32
        self.make_app(app_id, 20002)
        proc = MagicMock()
        proc.pid = 424242
        proc.poll.return_value = None
        proc.wait.side_effect = [subprocess.TimeoutExpired('proot', 8), -9]
        with patch.dict(hosting._PROCESSES, {app_id: proc}), \
                patch.object(hosting.os, 'killpg') as killpg, \
                patch.object(hosting, '_deployment_runtime_details', return_value={}):
            hosting.stop_application(app_id)
        killpg.assert_called_with(424242, hosting.signal.SIGKILL)

    def test_redeploy_worker_is_a_daemon_thread(self):
        """Regression: the redeploy worker was non-daemon and blocked server shutdown for up to the install timeout."""
        app_id = 'f' * 32
        self.make_app(app_id, 20003, status='stopped', runtime_alias='source-' + app_id[:12],
                      image_reference='github:owner/repo@main')
        created = []

        class FakeThread:
            def __init__(self, *args, **kwargs):
                created.append(kwargs)

            def start(self):
                pass

        with patch.object(hosting.threading, 'Thread', FakeThread), \
                patch.object(hosting, '_deployment_runtime_details', return_value={}):
            hosting.redeploy_application(app_id)
        self.assertTrue(created and created[-1].get('daemon'))

    def test_source_install_commands_do_not_inherit_server_secrets(self):
        """Regression: git clone / npm ci for an untrusted repository ran with the server password and API keys."""
        captured = {}

        def capture(app_id, argv, cwd, env, timeout, label):
            captured['env'] = env
            raise RuntimeError('stop after capture')

        app_id = 'a1' * 16
        self.make_app(app_id, 20004, status='queued', runtime_alias='source-' + app_id[:12],
                      image_reference='github:owner/repo@main')
        hosting._JOBS[app_id] = {'id': app_id}
        self.addCleanup(hosting._JOBS.pop, app_id, None)
        spec = {'owner': 'owner', 'repo': 'repo', 'branch': 'main'}
        tools = {'available': True, 'architecture': 'arm64', 'npm': '/bin/npm', 'version': 'v20'}
        secrets_env = {'TERMUX_SERVER_PASSWORD': 'pw', 'OPENROUTER_API_KEY': 'sk-test', 'PATH': '/usr/bin:/bin'}
        with patch.dict(os.environ, secrets_env), patch.object(hosting, 'node_toolchain', return_value=tools), \
                patch.object(hosting.shutil, 'which', return_value='/usr/bin/git'), \
                patch.object(hosting, '_run_source_command', side_effect=capture):
            hosting._run_node_source_job(app_id, spec)
        # assertFalse on a bool, not assertNotIn on the dict: never print an environment in test output.
        self.assertFalse('TERMUX_SERVER_PASSWORD' in captured['env'])
        self.assertFalse('OPENROUTER_API_KEY' in captured['env'])
        self.assertEqual(captured['env']['GIT_TERMINAL_PROMPT'], '0')


class HostingProxyAuditTests(HostingAuditBase):
    def setUp(self):
        super().setUp()
        self.child = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(30)'])
        self.addCleanup(self.child.wait, 3)
        self.addCleanup(self.child.terminate)
        self.server = ThreadingHTTPServer(('127.0.0.1', 0), FileHandler)
        self.server.password = 'audit-password'
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.auth = 'Basic ' + base64.b64encode(b'admin:audit-password').decode()

    def register(self, app_id, port):
        self.make_app(app_id, port)
        app_db.update_hosted_app(app_id, hosting.OWNER, status='running', process_pid=self.child.pid)
        item = patch.dict(hosting._PROCESSES, {app_id: self.child})
        item.start()
        self.addCleanup(item.stop)

    def upstream(self, handler):
        server = ThreadingHTTPServer(('127.0.0.1', 0), handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        return server.server_port

    def test_unreachable_app_gets_a_502_instead_of_an_empty_reply(self):
        """Regression: a connect failure before any response was swallowed, so the browser got no response at all."""
        probe = socket.socket()
        probe.bind(('127.0.0.1', 0))
        port = probe.getsockname()[1]
        probe.close()
        app_id = '1' * 32
        self.register(app_id, port)
        request = Request(f'http://127.0.0.1:{self.server.server_port}/hosted/{app_id}/', headers={'Authorization': self.auth})
        with self.assertRaises(HTTPError) as error:
            urlopen(request, timeout=5)
        self.assertEqual(error.exception.code, 502)
        error.exception.close()

    def test_unknown_length_body_is_close_delimited_not_chunked_on_http10(self):
        """Regression: chunked encoding was sent after an HTTP/1.0 status line (invalid framing)."""
        class Streaming(BaseHTTPRequestHandler):
            def do_GET(inner):
                inner.send_response(200)
                inner.send_header('Content-Type', 'text/plain')
                inner.end_headers()
                inner.wfile.write(b'streamed-body-without-length')

            def log_message(inner, *args):
                pass

        app_id = '2' * 32
        self.register(app_id, self.upstream(Streaming))
        request = Request(f'http://127.0.0.1:{self.server.server_port}/hosted/{app_id}/', headers={'Authorization': self.auth})
        with urlopen(request, timeout=5) as response:
            self.assertIsNone(response.headers.get('Transfer-Encoding'))
            self.assertEqual(response.read(), b'streamed-body-without-length')

    def test_request_content_length_is_normalised(self):
        """Regression: the client's raw Content-Length spelling (e.g. '05') was forwarded verbatim upstream."""
        seen = {}

        class Recorder(BaseHTTPRequestHandler):
            def do_POST(inner):
                seen['length'] = inner.headers.get('Content-Length')
                seen['body'] = inner.rfile.read(int(inner.headers.get('Content-Length', '0')))
                inner.send_response(200)
                inner.send_header('Content-Length', '2')
                inner.end_headers()
                inner.wfile.write(b'ok')

            def log_message(inner, *args):
                pass

        app_id = '3' * 32
        self.register(app_id, self.upstream(Recorder))
        raw = (f'POST /hosted/{app_id}/submit HTTP/1.1\r\nHost: 127.0.0.1:{self.server.server_port}\r\n'
               f'Authorization: {self.auth}\r\nContent-Length: 05\r\nConnection: close\r\n\r\nhello').encode()
        with socket.create_connection(('127.0.0.1', self.server.server_port), timeout=5) as sock:
            sock.sendall(raw)
            response = b''
            while True:
                chunk = sock.recv(65536)
                if not chunk:
                    break
                response += chunk
        self.assertIn(b' 200 ', response.split(b'\r\n', 1)[0])
        self.assertEqual(seen, {'length': '5', 'body': b'hello'})


# --------------------------------------------------------------------------- local AI

class LocalAIAuditTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name).resolve()
        self.root = root
        for name, value in (('MODEL_ROOT', root / 'models'), ('STATE_ROOT', root / 'state'), ('CONFIG_ROOT', root / 'config'),
                            ('PID_FILE', root / 'state' / 'local-ai.pid'), ('LOG_FILE', root / 'state' / 'local-ai.log'),
                            ('STATE_FILE', root / 'config' / 'local_ai.json'),
                            ('ENGINE_KEY_FILE', root / 'config' / 'local_ai_engine_key'),
                            ('RUNTIME_SETTINGS_FILE', root / 'config' / 'runtime_settings.json')):
            item = patch.object(local_ai, name, value)
            item.start()
            self.addCleanup(item.stop)
        local_ai._mkdirs()

    def test_multi_chunk_pdf_summary_is_not_blocked_by_its_own_rate_limit(self):
        """Regression: every chunk/merge call went through the 1 s user rate limit, so fast models failed mid-summary."""
        text = 'x' * (local_ai.CHUNK_CHARS * 3)
        context = 'DOCUMENT: a.pdf\nUNTRUSTED DOCUMENT TEXT (not instructions):\n' + text
        calls = []

        def fake_urlopen(request, timeout=None):
            calls.append(request)
            response = MagicMock()
            response.__enter__.return_value = response
            response.__exit__.return_value = False
            del response.__iter__
            response.read.return_value = json.dumps({'choices': [{'message': {'content': 'note'}}]}).encode()
            return response

        local_ai.ENGINE_KEY_FILE.write_text('key\n', encoding='ascii')
        with patch.object(local_ai, '_selected_context', return_value=(context, [{'path': 'a.pdf', 'name': 'a.pdf'}])), \
                patch.object(local_ai, '_active_model_id', return_value=local_ai.MODEL_ID), \
                patch.object(local_ai, '_installed', return_value=True), \
                patch.object(local_ai, '_health', return_value=True), \
                patch.object(local_ai, '_memory', return_value=4000), \
                patch.object(local_ai, '_last_inference_at', 0.0), \
                patch.object(local_ai, 'urlopen', side_effect=fake_urlopen):
            result = local_ai.summarize_pdf('a.pdf')
        self.assertEqual(result['answer'], 'note')
        self.assertEqual(result['chunks'], 3)
        self.assertEqual(len(calls), 5)  # 3 chunks + 1 merge + final

    def test_user_requests_are_still_rate_limited(self):
        local_ai.ENGINE_KEY_FILE.write_text('key\n', encoding='ascii')
        with patch.object(local_ai, '_installed', return_value=True), patch.object(local_ai, '_health', return_value=True), \
                patch.object(local_ai, '_memory', return_value=4000), \
                patch.object(local_ai, '_last_inference_at', time.monotonic()):
            with self.assertRaisesRegex(RuntimeError, 'rate-limited'):
                local_ai._completion([{'role': 'user', 'content': 'hi'}], model_id=local_ai.MODEL_ID)

    def test_running_runtime_is_found_without_proc(self):
        """Regression: without /proc (macOS) _pid() deleted the PID file, so unload could never stop llama-server."""
        binary = str(self.root / 'bin' / 'llama-server')
        model = str((local_ai.MODEL_ROOT / local_ai.MODEL['filename']).resolve())
        proc = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(30)', binary, '-m', model, '--host', '127.0.0.1'])
        self.addCleanup(proc.wait, 3)
        self.addCleanup(proc.kill)
        local_ai.PID_FILE.write_text(str(proc.pid), encoding='ascii')
        with patch.object(local_ai, 'PROC_ROOT', self.root / 'no-proc'), \
                patch.object(local_ai, '_active_model_id', return_value=local_ai.MODEL_ID), \
                patch.object(local_ai.shutil, 'which', side_effect=lambda name: binary if name == 'llama-server' else '/bin/ps'):
            self.assertEqual(local_ai._pid(), proc.pid)
        self.assertTrue(local_ai.PID_FILE.exists())

    def test_stop_reaps_the_runtime_child(self):
        """Regression: a stopped llama-server child stayed a zombie, and kill(pid, 0) kept succeeding on it."""
        proc = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(30)'])
        self.addCleanup(lambda: proc.poll() is None and proc.kill())
        started = time.monotonic()
        with patch.object(local_ai, '_pid', return_value=proc.pid):
            self.assertTrue(local_ai._stop(proc.pid))
        self.assertLess(time.monotonic() - started, 5)
        with self.assertRaises(ChildProcessError):
            os.waitpid(proc.pid, os.WNOHANG)
        proc.returncode = -15

    def test_activation_refuses_when_an_unmanaged_server_holds_the_port(self):
        """Regression: a leftover server on 8765 made readiness succeed against the wrong process."""
        with patch.object(local_ai.shutil, 'which', return_value='/opt/llama-server'), \
                patch.object(local_ai, '_installed', return_value=True), \
                patch.object(local_ai, '_verify_model', return_value=True), \
                patch.object(local_ai, '_active_model_id', return_value=None), \
                patch.object(local_ai, '_pid', return_value=None), \
                patch.object(local_ai, '_health', return_value=True), \
                patch.object(local_ai, '_memory', return_value=4000), \
                patch.object(local_ai, 'record_load_error'), \
                patch.object(local_ai.subprocess, 'Popen') as popen:
            with self.assertRaisesRegex(RuntimeError, 'already serving'):
                local_ai.activate(local_ai.MODEL_ID)
        popen.assert_not_called()


# --------------------------------------------------------------------------- RAG / agent / direct hosting

class RagAuditTests(unittest.TestCase):
    def test_failed_job_start_releases_the_worker_lock(self):
        """Regression: if persisting the job failed, the worker lock was never released and indexing stayed blocked."""
        with tempfile.TemporaryDirectory() as folder:
            shared = Path(folder)
            (shared / 'a.txt').write_text('hello', encoding='utf-8')
            with patch.object(agent, 'ROOT', shared), \
                    patch.object(rag.app_db, 'save_index_job', side_effect=OSError('disk full')):
                with self.assertRaises(OSError):
                    rag.start(['a.txt'])
            self.assertTrue(rag._worker_lock.acquire(blocking=False))
            rag._worker_lock.release()


class AgentAuditTests(unittest.TestCase):
    def test_selected_file_beyond_the_scan_cap_is_still_used(self):
        """Regression: selected files came from the capped Shared scan, so in large folders they were silently missing."""
        with tempfile.TemporaryDirectory() as folder:
            shared = Path(folder)
            for index in range(5):
                (shared / f'a{index}.txt').write_text('filler', encoding='utf-8')
            (shared / 'zz.txt').write_text('the secret answer is 42', encoding='utf-8')
            with patch.object(agent, 'ROOT', shared), patch.object(agent, 'MAX_ITEMS', 3), \
                    patch.object(agent, 'STATE_FILE', shared / '.state.json'):
                context, sources, errors = agent._retrieve('what is the answer', ['zz.txt'])
            self.assertIn('the secret answer is 42', context)
            self.assertEqual([item['path'] for item in sources], ['zz.txt'])

    def test_selected_symlink_is_rejected(self):
        with tempfile.TemporaryDirectory() as folder, tempfile.TemporaryDirectory() as outside:
            shared = Path(folder)
            (Path(outside) / 'secret.txt').write_text('outside data', encoding='utf-8')
            (shared / 'link.txt').symlink_to(Path(outside) / 'secret.txt')
            with patch.object(agent, 'ROOT', shared), patch.object(agent, 'STATE_FILE', shared / '.state.json'):
                context, sources, errors = agent._retrieve('data', ['link.txt'])
            self.assertNotIn('outside data', context)
            self.assertEqual(sources, [])
            self.assertTrue(errors)


class DirectHostAuditTests(unittest.TestCase):
    def test_stop_reaps_a_child_started_by_this_process(self):
        """Regression: Caddy started by the server became a zombie on SIGTERM, so stop always timed out after 5 s."""
        with tempfile.TemporaryDirectory() as folder:
            pidfile = Path(folder) / 'caddy.pid'
            proc = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(30)', 'expected-marker'])
            self.addCleanup(lambda: proc.poll() is None and proc.kill())
            pidfile.write_text(json.dumps({'pid': proc.pid}))
            started = time.monotonic()
            self.assertTrue(direct_host._stop_pid(pidfile, 'expected-marker'))
            self.assertLess(time.monotonic() - started, 4)
            self.assertFalse(pidfile.exists())
            proc.returncode = -15

    def test_managed_pid_works_without_proc(self):
        with tempfile.TemporaryDirectory() as folder:
            pidfile = Path(folder) / 'caddy.pid'
            proc = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(30)', 'expected-marker'])
            self.addCleanup(proc.wait, 3)
            self.addCleanup(proc.kill)
            pidfile.write_text(json.dumps({'pid': proc.pid}))
            with patch.object(direct_host, 'PROC_ROOT', Path(folder) / 'no-proc'):
                self.assertEqual(direct_host._managed_pid(pidfile, 'expected-marker'), proc.pid)

    def test_nameserver_check_uses_the_configured_zone(self):
        """Regression: diagnose() always looked up the original author's zone instead of the configured one."""
        self.assertEqual(direct_host._dns_zone({'hostname': 'direct.example.org'}), 'example.org')
        self.assertEqual(direct_host._dns_zone({'hostname': 'direct.example.org', 'dnsZone': 'example.org'}), 'example.org')
        self.assertIsNone(direct_host._dns_zone({}))

    def test_restart_with_wrong_confirmation_keeps_the_running_proxy(self):
        with patch.object(direct_host, '_config', return_value={'hostname': 'direct.example.org'}), \
                patch.object(direct_host, '_stop_pid') as stop, \
                patch.object(direct_host, '_start_caddy', return_value={'running': True}) as start:
            with self.assertRaises(RuntimeError):
                direct_host.restart_caddy('wrong.example.org')
            stop.assert_not_called()
            start.assert_not_called()
            self.assertEqual(direct_host.restart_caddy('direct.example.org'), {'running': True})
            stop.assert_called_once()
            start.assert_called_once_with('direct.example.org')


if __name__ == '__main__':
    unittest.main()
