import base64
import json
import os
import socket
import select
import struct
import subprocess
import shlex
import shutil
import tempfile
from pathlib import Path
import threading
import time
import unittest
from unittest.mock import patch
from http.server import ThreadingHTTPServer
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import dev_terminal
from server import FileHandler


class DevTerminalTests(unittest.TestCase):
    def setUp(self):
        self.http = ThreadingHTTPServer(('127.0.0.1', 0), FileHandler)
        self.http.password = 'dev-test-password'
        self.thread = threading.Thread(target=self.http.serve_forever, daemon=True)
        self.thread.start()
        self.host = '127.0.0.1:' + str(self.http.server_port)
        self.base = 'http://' + self.host
        self.auth = 'Basic ' + base64.b64encode(b'admin:dev-test-password').decode()
        self.sessions = []

    def tearDown(self):
        for sid in self.sessions:
            dev_terminal.MANAGER.close('admin', sid)
        self.http.shutdown()
        self.http.server_close()
        self.thread.join(timeout=2)

    def request(self, path, method='GET', body=None, auth=True, origin=True):
        headers = {}
        if auth:
            headers['Authorization'] = self.auth
        if origin:
            headers.update({'Origin': self.base, 'Sec-Fetch-Site': 'same-origin'})
        data = None
        if body is not None:
            data = json.dumps(body).encode()
            headers['Content-Type'] = 'application/json'
        return Request(self.base + path, data=data, method=method, headers=headers)

    def api(self, path, method='GET', body=None):
        with urlopen(self.request(path, method, body), timeout=5) as response:
            payload = response.read()
            return response.status, json.loads(payload) if response.headers.get('Content-Type', '').startswith('application/json') else payload

    def create(self):
        status, data = self.api('/api/dev/sessions', 'POST', {})
        self.assertEqual(status, 201)
        self.sessions.append(data['id'])
        return data['id']

    @unittest.skipUnless(dev_terminal.MANAGER.shell, 'Termux Bash/Zsh is unavailable')
    def test_pty_exec_resize_interrupt_and_isolated_sessions(self):
        first_id = self.create()
        second_id = self.create()
        first = dev_terminal.MANAGER.get('admin', first_id)
        second = dev_terminal.MANAGER.get('admin', second_id)
        self.assertIsNone(dev_terminal.MANAGER.get('another-admin', first_id))
        first.write(b"printf 'TERMUX_PTY_OK\\n'; echo HIST_FILE=$HISTFILE; python -c 'print(40+2)'; printf 'COMMAND_DONE\\n'\n")
        deadline = time.monotonic() + 8
        output = b''
        while time.monotonic() < deadline:
            output = first.snapshot(0)[0]
            if b'\r\n42\r\n' in output and b'\r\nCOMMAND_DONE\r\n' in output:
                break
            time.sleep(.05)
        self.assertIn(b'TERMUX_PTY_OK', output)
        self.assertIn(b'HIST_FILE=/dev/null', output)
        self.assertIn(b'\r\n42\r\n', output)
        self.assertIn('/home', first.state()['cwd'])
        self.assertTrue(first.resize(40, 100))
        size = struct.unpack('HHHH', __import__('fcntl').ioctl(first.fd, __import__('termios').TIOCGWINSZ, b'\0' * 8))
        self.assertEqual(size[:2], (40, 100))
        first.write(b'sleep 30\n')
        time.sleep(.25)
        self.assertTrue(any(pid != first.pid for pid in dev_terminal.session_processes(first.pid, active_only=True)))
        first.write(b'\x03')
        time.sleep(.15)
        first.write(b"printf 'AFTER_INTERRUPT\\n'\n")
        deadline = time.monotonic() + 4
        while time.monotonic() < deadline and b'AFTER_INTERRUPT' not in first.snapshot(0)[0]:
            time.sleep(.05)
        self.assertIn(b'AFTER_INTERRUPT', first.snapshot(0)[0])
        second.write(b"printf 'OTHER_SESSION_OK\\n'\n")
        with urlopen(self.request('/api/dev/sessions/' + first_id, 'DELETE'), timeout=5) as response:
            self.assertEqual(response.status, 200)
        self.sessions.remove(first_id)
        self.assertFalse(second.closed)
        self.assertTrue(second.write(b"printf 'SECOND_STILL_ALIVE\\n'\n"))
        deadline = time.monotonic() + 4
        while time.monotonic() < deadline and b'SECOND_STILL_ALIVE' not in second.snapshot(0)[0]:
            time.sleep(.05)
        self.assertIn(b'SECOND_STILL_ALIVE', second.snapshot(0)[0])

    def test_shell_falls_back_to_termux_bash_when_supervisor_omits_shell(self):
        prefix = os.environ.get('PREFIX')
        if not prefix:
            self.skipTest('Termux PREFIX is unavailable')
        with patch.dict(os.environ, {'PREFIX': prefix}, clear=True):
            self.assertEqual(dev_terminal.termux_shell(), os.path.realpath(os.path.join(prefix, 'bin', 'bash')))

    @patch.dict('os.environ', {'MYFOREVER_FRONTEND': 'legacy'})  # these assert the legacy pages
    def test_admin_page_and_terminal_assets_remain_authenticated(self):
        for route in ('/dev', '/api/dev/status', '/api/dev/sessions', '/assets/xterm/xterm.js'):
            with self.subTest(route=route), self.assertRaises(HTTPError) as denied:
                urlopen(self.request(route, auth=False), timeout=3)
            self.assertEqual(denied.exception.code, 401)
        status, page = self.api('/dev')
        self.assertEqual(status, 200)
        self.assertIn(b'id="menuDevLink"', page)
        self.assertIn(b'id="terminal"', page)
        status, health = self.api('/api/dev/status')
        self.assertEqual(status, 200)
        self.assertIn('available', health)
        status, asset = self.api('/assets/xterm/xterm.js')
        self.assertEqual(status, 200)
        self.assertGreater(len(asset), 300000)
        # The optional GPU renderer is served from the same pinned allowlist, and also needs authentication.
        status, webgl = self.api('/assets/xterm/addon-webgl.js')
        self.assertEqual(status, 200)
        self.assertIn(b'WebglAddon', webgl[:400])
        with self.assertRaises(HTTPError) as denied_webgl:
            urlopen(self.request('/assets/xterm/addon-webgl.js', auth=False), timeout=3)
        self.assertEqual(denied_webgl.exception.code, 401)
        with self.assertRaises(HTTPError) as missing:
            urlopen(self.request('/assets/xterm/not-a-file.js'), timeout=3)
        self.assertEqual(missing.exception.code, 404)

    def test_create_requires_same_origin_and_does_not_accept_shell_commands(self):
        req = self.request('/api/dev/sessions', 'POST', {}, origin=False)
        with self.assertRaises(HTTPError) as error:
            urlopen(req, timeout=3)
        self.assertEqual(error.exception.code, 403)
        req = self.request('/api/dev/sessions', 'POST', {'command': 'id'})
        with self.assertRaises(HTTPError) as error:
            urlopen(req, timeout=3)
        self.assertEqual(error.exception.code, 400)
        req = self.request('/api/dev/tickets', 'POST', {'sessionId': 'a' * 32}, origin=False)
        with self.assertRaises(HTTPError) as error:
            urlopen(req, timeout=3)
        self.assertEqual(error.exception.code, 403)

    def test_ticket_is_single_use_and_bound_to_origin_purpose_and_session(self):
        sid = 'A' * 32
        store = dev_terminal.TicketStore()
        ticket = store.issue('admin', sid, 'connect', 'https://files.example')
        self.assertIsNone(store.consume(ticket, 'https://attacker.example'))
        claim = store.consume(ticket, 'https://files.example', sid, 'connect')
        self.assertEqual(claim[0:3], ('admin', sid, 'connect'))
        self.assertIsNone(store.consume(ticket, 'https://files.example'))

    def test_extra_key_toolbar_sequences_and_modifier_encoding(self):
        from pathlib import Path
        page = Path(__file__).resolve().parents[1].joinpath('dev.html').read_text()
        self.assertIn('role="toolbar" aria-label="Termux extra keys"', page)
        for key in ('ESC', 'TAB', 'CTRL', 'ALT', 'HOME', 'END', 'PGUP', 'PGDN', 'UP', 'DOWN',
                    'LEFT', 'RIGHT', 'SLASH', 'MINUS', 'PIPE', 'TILDE', 'CTRL+C', 'CTRL+D', 'CTRL+Z'):
            self.assertIn(key, page)
        self.assertIn("event.target.closest('button')", page)
        self.assertIn("event.pointerType!=='keyboard')event.preventDefault()", page)
        self.assertNotIn("bar.addEventListener('touchstart'", page)
        self.assertIn("viewport.addEventListener('touchstart'", page)
        helpers = page.split('/* EXTRA_KEY_FUNCTIONS_BEGIN */', 1)[1].split('/* EXTRA_KEY_FUNCTIONS_END */', 1)[0]
        probe = helpers + r"""
console.log(JSON.stringify({keys:extraKeySequences,shortcuts:extraShortcutSequences,ctrlA:modifiedTerminalInput('a',true,false),altX:modifiedTerminalInput('x',false,true),ctrlUp:modifiedTerminalInput(extraKeySequences.UP,true,false),altUp:modifiedTerminalInput(extraKeySequences.UP,false,true),ctrlAltPgdn:modifiedTerminalInput(extraKeySequences.PGDN,true,true)}));
"""
        result = subprocess.run(['node', '-e', probe], capture_output=True, text=True, check=True, timeout=5)
        values = json.loads(result.stdout)
        self.assertEqual(values['keys'], {'ESC':'\x1b','TAB':'\t','HOME':'\x1b[H','END':'\x1b[F',
            'PGUP':'\x1b[5~','PGDN':'\x1b[6~','UP':'\x1b[A','DOWN':'\x1b[B','RIGHT':'\x1b[C',
            'LEFT':'\x1b[D','SLASH':'/','MINUS':'-','PIPE':'|','TILDE':'~'})
        self.assertEqual(values['shortcuts'], {'CTRL+C':'\x03','CTRL+D':'\x04','CTRL+Z':'\x1a'})
        self.assertEqual(values['ctrlA'], '\x01')
        self.assertEqual(values['altX'], '\x1bx')
        self.assertEqual(values['ctrlUp'], '\x1b[1;5A')
        self.assertEqual(values['altUp'], '\x1b[1;3A')
        self.assertEqual(values['ctrlAltPgdn'], '\x1b[6;7~')
        self.assertEqual(page.count('term.onData(data=>sendTerminalInput(data))'), 1)

    @unittest.skipUnless(dev_terminal.MANAGER.shell and shutil.which('node'), 'Termux shell and Node.js are required')
    def test_extra_key_sequences_reach_a_real_pty_exactly_once_over_websocket(self):
        from pathlib import Path
        sid = self.create()
        _, grant = self.api('/api/dev/tickets', 'POST', {'sessionId': sid})
        sock, response = self.ws_connect(grant['ticket'])
        self.addCleanup(sock.close)
        self.assertIn(b'101 Switching Protocols', response)
        opcode, payload = self.recv_frame(sock)
        self.assertEqual(json.loads(payload)['type'], 'ready')
        sock.sendall(self.client_frame(1, json.dumps({'type':'attach','cursor':0}).encode()))
        attached = False
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline and not attached:
            try: opcode, payload = self.recv_frame(sock)
            except socket.timeout: continue
            if opcode == 1: attached = json.loads(payload).get('type') == 'attached'
        self.assertTrue(attached)

        page = Path(__file__).resolve().parents[1].joinpath('dev.html').read_text()
        helpers = page.split('/* EXTRA_KEY_FUNCTIONS_BEGIN */', 1)[1].split('/* EXTRA_KEY_FUNCTIONS_END */', 1)[0]
        probe = helpers + r"""
console.log(JSON.stringify([...Object.values(extraKeySequences),...Object.values(extraShortcutSequences),modifiedTerminalInput('a',true,false),modifiedTerminalInput(extraKeySequences.UP,true,false),modifiedTerminalInput('x',false,true),modifiedTerminalInput(extraKeySequences.UP,false,true),modifiedTerminalInput(extraKeySequences.PGDN,true,true),...Array(5).fill(extraKeySequences.UP)]));
"""
        result = subprocess.run(['node', '-e', probe], capture_output=True, text=True, check=True, timeout=5)
        sequences = json.loads(result.stdout)
        expected = ''.join(sequences).encode()
        program = ('import sys,tty; tty.setraw(sys.stdin.fileno()); sys.stdout.write("EXTRA_READY"); '
                   f'sys.stdout.flush(); data=sys.stdin.buffer.read({len(expected)}); '
                   'sys.stdout.write("EXTRA_HEX:"+data.hex()+"\\n"); sys.stdout.flush()')
        command = 'python -c ' + shlex.quote(program) + '\n'
        sock.sendall(self.client_frame(1, json.dumps({'type':'input','data':command}).encode()))
        output = bytearray()
        deadline = time.monotonic() + 8
        while time.monotonic() < deadline and b'\rEXTRA_READY' not in output:
            try: opcode, payload = self.recv_frame(sock)
            except socket.timeout: continue
            if opcode == 2: output.extend(payload[8:])
        self.assertIn(b'\rEXTRA_READY', output)
        for sequence in sequences:
            sock.sendall(self.client_frame(1, json.dumps({'type':'input','data':sequence}).encode()))
        deadline = time.monotonic() + 8
        marker = b'EXTRA_HEX:' + expected.hex().encode()
        while time.monotonic() < deadline and marker not in output:
            try: opcode, payload = self.recv_frame(sock)
            except socket.timeout: continue
            if opcode == 2: output.extend(payload[8:])
        self.assertIn(marker, output, 'PTY byte capture must match one exact sequence for each toolbar action')
        with urlopen(self.request('/api/dev/sessions/' + sid, 'DELETE'), timeout=5) as response:
            self.assertEqual(response.status, 200)
        self.sessions.remove(sid)

    @unittest.skipUnless(dev_terminal.MANAGER.shell and shutil.which('node'), 'Termux shell and Node.js are required')
    def test_large_unicode_paste_is_chunked_and_keeps_websocket_and_pty_alive(self):
        from hashlib import sha256
        from pathlib import Path

        page = Path(__file__).resolve().parents[1].joinpath('dev.html').read_text()
        helpers = page.split('/* TERMINAL_INPUT_HELPERS_BEGIN */', 1)[1].split('/* TERMINAL_INPUT_HELPERS_END */', 1)[0]
        pasted = ('clipboard café 😀 line\n').encode('utf-8').decode('utf-8') * 1400
        probe = helpers + '\nconsole.log(JSON.stringify(splitTerminalInput(' + json.dumps(pasted) + ')));\n'
        result = subprocess.run(['node', '-e', probe], capture_output=True, text=True, check=True, timeout=5)
        chunks = json.loads(result.stdout)
        self.assertGreater(len(chunks), 1)
        self.assertEqual(''.join(chunks), pasted)
        self.assertTrue(all(len(chunk.encode('utf-8')) <= 4096 for chunk in chunks))

        sid = self.create()
        _, grant = self.api('/api/dev/tickets', 'POST', {'sessionId': sid})
        sock, response = self.ws_connect(grant['ticket'])
        self.addCleanup(sock.close)
        self.assertIn(b'101 Switching Protocols', response)
        opcode, payload = self.recv_frame(sock)
        self.assertEqual(json.loads(payload)['type'], 'ready')
        sock.sendall(self.client_frame(1, json.dumps({'type':'attach','cursor':0}).encode()))
        attached = False
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline and not attached:
            try:
                opcode, payload = self.recv_frame(sock)
            except socket.timeout:
                continue
            if opcode == 1:
                attached = json.loads(payload).get('type') == 'attached'
        self.assertTrue(attached)

        expected = pasted.encode('utf-8')
        digest = sha256(expected).hexdigest()
        program = ('import sys,tty,hashlib; tty.setraw(sys.stdin.fileno()); '
                   'sys.stdout.write("PASTE_READY"); sys.stdout.flush(); '
                   f'data=sys.stdin.buffer.read({len(expected)}); '
                   'print("PASTE_SHA256:"+hashlib.sha256(data).hexdigest(), flush=True)')
        command = 'python -c ' + shlex.quote(program) + '\n'
        sock.sendall(self.client_frame(1, json.dumps({'type':'input','data':command}).encode()))
        output = bytearray()
        deadline = time.monotonic() + 8
        while time.monotonic() < deadline and b'PASTE_READY' not in output:
            try:
                opcode, payload = self.recv_frame(sock)
            except socket.timeout:
                continue
            if opcode == 2:
                output.extend(payload[8:])
        self.assertIn(b'PASTE_READY', output)

        for chunk in chunks:
            message = json.dumps({'type':'input','data':chunk}, ensure_ascii=True).encode()
            self.assertLessEqual(len(message), dev_terminal.MAX_FRAME)
            self.assertLessEqual(len(chunk.encode('utf-8')), dev_terminal.MAX_INPUT)
            sock.sendall(self.client_frame(1, message))
        marker = ('PASTE_SHA256:' + digest).encode()
        deadline = time.monotonic() + 15
        while time.monotonic() < deadline and marker not in output:
            try:
                opcode, payload = self.recv_frame(sock)
            except socket.timeout:
                continue
            if opcode == 2:
                output.extend(payload[8:])
        self.assertIn(marker, output, 'the full UTF-8 paste should arrive in order at the same PTY')

        sock.sendall(self.client_frame(1, json.dumps({'type':'heartbeat','at':99}).encode()))
        heartbeat = False
        deadline = time.monotonic() + 4
        while time.monotonic() < deadline and not heartbeat:
            try:
                opcode, payload = self.recv_frame(sock)
            except socket.timeout:
                continue
            if opcode == 1 and json.loads(payload).get('type') == 'heartbeat':
                heartbeat = True
        self.assertTrue(heartbeat, 'the WebSocket must remain connected after a large paste')
        session = dev_terminal.MANAGER.get('admin', sid)
        self.assertIsNotNone(session)
        self.assertFalse(session.closed)

    @unittest.skipUnless(dev_terminal.MANAGER.shell, 'Termux Bash/Zsh is unavailable')
    def test_arrow_home_end_and_control_keys_work_in_interactive_shell(self):
        sid = self.create()
        session = dev_terminal.MANAGER.get('admin', sid)
        session.write(b"printf 'EXTRA_HISTORY_MARK\\n'\n")
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline and session.snapshot(0)[0].count(b'EXTRA_HISTORY_MARK') < 2:
            time.sleep(.05)
        self.assertGreaterEqual(session.snapshot(0)[0].count(b'EXTRA_HISTORY_MARK'), 2)
        session.write(b'\x1b[A\n')
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline and session.snapshot(0)[0].count(b'EXTRA_HISTORY_MARK') < 4:
            time.sleep(.05)
        self.assertGreaterEqual(session.snapshot(0)[0].count(b'EXTRA_HISTORY_MARK'), 4,
                                'Up must recall the previous shell command')

        session.write(b"printf 'HOME_END_OK\\n'; echo END_OF_LINE")
        session.write(b'\x1b[H')
        session.write(b'echo PREFIX; ')
        session.write(b'\x1b[F\n')
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline and b'HOME_END_OK' not in session.snapshot(0)[0]:
            time.sleep(.05)
        output = session.snapshot(0)[0]
        self.assertIn(b'PREFIX', output)
        self.assertIn(b'HOME_END_OK', output)
        self.assertIn(b'END_OF_LINE', output)

        session.write(b'cat\n')
        time.sleep(.1)
        session.write(b'\x04')
        session.write(b"echo AFTER_CTRL_D\n")
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline and b'AFTER_CTRL_D' not in session.snapshot(0)[0]:
            time.sleep(.05)
        self.assertIn(b'AFTER_CTRL_D', session.snapshot(0)[0], 'Ctrl+D exits the foreground reader, not the shell')

        session.write(b'sleep 10\n')
        time.sleep(.15)
        session.write(b'\x1a')
        deadline = time.monotonic() + 4
        while time.monotonic() < deadline and b'Stopped' not in session.snapshot(0)[0]:
            time.sleep(.05)
        self.assertIn(b'Stopped', session.snapshot(0)[0], 'Ctrl+Z suspends the foreground process')
        session.write(b'kill %1; echo AFTER_CTRL_Z\n')
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline and b'AFTER_CTRL_Z' not in session.snapshot(0)[0]:
            time.sleep(.05)
        self.assertIn(b'AFTER_CTRL_Z', session.snapshot(0)[0])

    @unittest.skipUnless(dev_terminal.MANAGER.shell and os.access('/system/bin/vi', os.X_OK),
                         'Termux shell and Android Toybox vi are required')
    def test_extra_key_escape_and_arrows_work_in_android_vi(self):
        sid = self.create()
        session = dev_terminal.MANAGER.get('admin', sid)
        with tempfile.TemporaryDirectory(prefix='myforever-extra-keys-') as directory:
            target = os.path.join(directory, 'editor.txt')
            session.write(('vi ' + shlex.quote(target) + '\n').encode())
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline and b'\x1b[2J' not in session.snapshot(0)[0]:
                time.sleep(.05)
            session.write(b'iEXTRA_KEYS_VI_OK')
            session.write(b'\x1b')
            session.write(b'\x1b[H\x1b[F')
            session.write(b':wq\n')
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline and not os.path.isfile(target):
                time.sleep(.05)
            self.assertTrue(os.path.isfile(target), 'Escape and editor navigation should return vi to command mode and save')
            self.assertIn(b'EXTRA_KEYS_VI_OK', Path(target).read_bytes())

    @unittest.skipUnless(dev_terminal.MANAGER.shell, 'Termux Bash/Zsh is unavailable')
    def test_websocket_ticket_connects_to_real_shell_and_reauthenticates(self):
        sid = self.create()
        _, grant = self.api('/api/dev/tickets', 'POST', {'sessionId': sid})
        sock, response = self.ws_connect(grant['ticket'])
        self.assertIn(b'101 Switching Protocols', response)
        opcode, payload = self.recv_frame(sock)
        self.assertEqual(opcode, 1)
        self.assertEqual(json.loads(payload)['type'], 'ready')
        time.sleep(1.2)  # The upgrade can complete before a tunneled client sends attach.
        with self.assertRaises(HTTPError) as busy:
            urlopen(self.request('/api/dev/tickets', 'POST', {'sessionId': sid}), timeout=3)
        self.assertEqual(busy.exception.code, 409)
        sock.sendall(self.client_frame(1, json.dumps({'type': 'attach', 'cursor': 0}).encode()))
        output = bytearray()
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            opcode, payload = self.recv_frame(sock)
            if opcode == 2:
                output.extend(payload[8:])
                break
        sent_at = time.monotonic()
        sock.sendall(self.client_frame(1, json.dumps({'type': 'input', 'data': 'echo WS_PTY_OK'+chr(10)}).encode()))
        deadline = sent_at + 5
        while time.monotonic() < deadline and b'WS_PTY_OK' not in output:
            try:
                opcode, payload = self.recv_frame(sock)
            except socket.timeout:
                continue
            if opcode == 2:
                output.extend(payload[8:])
        self.assertIn(b'WS_PTY_OK', output)
        self.assertLess(time.monotonic() - sent_at, 3.0, 'PTY output should be streamed without multi-second polling delays')
        sock.sendall(self.client_frame(1, json.dumps({'type': 'heartbeat', 'at': 123}).encode()))
        heartbeat_ok = False
        deadline = time.monotonic() + 3
        while time.monotonic() < deadline and not heartbeat_ok:
            try:
                opcode, payload = self.recv_frame(sock)
            except socket.timeout:
                continue
            if opcode == 1 and json.loads(payload).get('type') == 'heartbeat':
                heartbeat_ok = True
        self.assertTrue(heartbeat_ok, 'application heartbeat must be acknowledged')
        _, renew = self.api('/api/dev/tickets', 'POST', {'sessionId': sid, 'purpose': 'reauth'})
        sock.sendall(self.client_frame(1, json.dumps({'type': 'reauth', 'ticket': renew['ticket']}).encode()))
        authorized = False
        deadline = time.monotonic() + 3
        while time.monotonic() < deadline and not authorized:
            try:
                opcode, payload = self.recv_frame(sock)
            except socket.timeout:
                continue
            if opcode == 1:
                authorized = json.loads(payload).get('type') == 'authorized'
        self.assertTrue(authorized)
        sock.close()
        session = dev_terminal.MANAGER.get('admin', sid)
        deadline = time.monotonic() + 3
        while time.monotonic() < deadline and session.attached:
            time.sleep(.05)
        self.assertFalse(session.attached)
        _, reconnect_grant = self.api('/api/dev/tickets', 'POST', {'sessionId': sid})
        resumed, resume_response = self.ws_connect(reconnect_grant['ticket'])
        self.assertIn(b'101 Switching Protocols', resume_response)
        opcode, payload = self.recv_frame(resumed)
        self.assertEqual(json.loads(payload)['session']['id'], sid)
        resumed.sendall(self.client_frame(1, json.dumps({'type': 'attach', 'cursor': 0}).encode()))
        replay = bytearray()
        deadline = time.monotonic() + 4
        while time.monotonic() < deadline and b'WS_PTY_OK' not in replay:
            try:
                opcode, payload = self.recv_frame(resumed)
            except socket.timeout:
                continue
            if opcode == 2:
                replay.extend(payload[8:])
        self.assertIn(b'WS_PTY_OK', replay)
        resumed.sendall(self.client_frame(1, json.dumps({'type': 'input', 'data': 'echo WS_RECONNECT_OK'+chr(10)}).encode()))
        deadline = time.monotonic() + 3
        while time.monotonic() < deadline and b'WS_RECONNECT_OK' not in replay:
            try:
                opcode, payload = self.recv_frame(resumed)
            except socket.timeout:
                continue
            if opcode == 2:
                replay.extend(payload[8:])
        self.assertIn(b'WS_RECONNECT_OK', replay)
        resumed.close()
        with urlopen(self.request('/api/dev/sessions/' + sid, 'DELETE'), timeout=5) as response:
            self.assertEqual(response.status, 200)
        self.sessions.remove(sid)

    @unittest.skipUnless(dev_terminal.MANAGER.shell, 'Termux Bash/Zsh is unavailable')
    def test_stale_controller_lease_can_be_reclaimed_without_replacing_the_shell(self):
        sid = self.create()
        session = dev_terminal.MANAGER.get('admin', sid)
        old = session.attach()
        self.assertTrue(old)
        session.controller_activity = time.monotonic() - dev_terminal.CONTROLLER_LEASE - 1
        fresh = session.attach()
        self.assertTrue(fresh)
        self.assertNotEqual(old, fresh)
        self.assertFalse(session.is_controller(old))
        self.assertTrue(session.is_controller(fresh))
        # A late close from the dropped browser must not detach its replacement.
        session.detach(old)
        self.assertTrue(session.is_controller(fresh))
        self.assertEqual(len(dev_terminal.session_processes(session.pid)), 1)

    def test_ticket_expiry_and_connection_busy_are_reported_without_ticket_churn(self):
        store = dev_terminal.TicketStore()
        ticket = store.issue('admin', 'A' * 32, 'connect', 'https://files.example')
        with patch.object(dev_terminal.time, 'monotonic', return_value=time.monotonic() + dev_terminal.TICKET_TTL + 1):
            self.assertIsNone(store.consume(ticket, 'https://files.example'))

    def test_client_uses_single_flight_state_machine_attach_ack_and_bounded_heartbeat(self):
        from pathlib import Path
        page = Path(__file__).resolve().parents[1].joinpath('dev.html').read_text()
        self.assertIn('connectPromise', page)
        self.assertIn('connectGeneration', page)
        self.assertIn('readyState!==WebSocket.CLOSED&&ws.readyState!==WebSocket.CLOSING', page)
        self.assertIn("if(socket!==ws)return", page)
        self.assertIn("m.type==='attached'", page)
        self.assertIn("type:'heartbeat'", page)
        self.assertIn("Math.min(30000", page)
        self.assertNotIn("setInterval(async()=>", page)

    def test_classic_page_stops_on_a_takeover_close_and_takes_back_only_on_request(self):
        from pathlib import Path
        page = Path(__file__).resolve().parents[1].joinpath('dev.html').read_text()
        code = str(dev_terminal.TAKEN_OVER_CODE)
        # The takeover close is handled before any reconnect path, and blocks automatic reconnects.
        close_handler = page.split('socket.onclose=', 1)[1]
        self.assertLess(close_handler.index(f'e.code==={code}'), close_handler.index('scheduleReconnect('))
        self.assertIn(f'if(e.code==={code}){{takenOver=true;', page)
        self.assertIn('if(closing||fatalAuth||takenOver||', page)
        self.assertIn("if(!sessionId||closing||fatalAuth||takenOver)return", page)
        # Only the Reconnect button asks for a takeover ticket.
        self.assertIn("purpose:takeover?'takeover':'connect'", page)
        self.assertIn("connect('manual_retry',takeover)", page)

    @unittest.skipUnless(dev_terminal.MANAGER.shell, 'Termux Bash/Zsh is unavailable')
    def test_pty_captures_more_than_five_thousand_output_lines(self):
        sid = self.create()
        session = dev_terminal.MANAGER.get('admin', sid)
        session.write(b"for i in {1..5001}; do printf '%s\\n' \"$i\"; done; printf 'LARGE_OUTPUT_COMPLETE\\n'\n")
        deadline = time.monotonic() + 12
        output = b''
        while time.monotonic() < deadline:
            output = session.snapshot(0)[0]
            if b'\r\nLARGE_OUTPUT_COMPLETE\r\n' in output:
                break
            time.sleep(.05)
        self.assertIn(b'\r\nLARGE_OUTPUT_COMPLETE\r\n', output)
        self.assertIn(b'5001', output)
        self.assertGreaterEqual(output.count(b'\n'), 5000)

    def test_terminal_mobile_scrollback_settings_clipboard_and_resize_controls(self):
        from pathlib import Path
        page = Path(__file__).resolve().parents[1].joinpath('dev.html').read_text()
        self.assertIn('scrollback:terminalSettings.scrollback', page)
        self.assertIn('term.scrollLines(lines)', page)
        self.assertIn("alternate:term.buffer.active.type==='alternate'", page)
        self.assertIn('id="scrollToBottom"', page)
        self.assertIn('if(!fit||!term)return', page)
        self.assertIn('lastSentSize', page)
        self.assertIn('window.visualViewport?.addEventListener', page)
        self.assertIn('navigator.clipboard?.readText', page)
        self.assertIn('id="terminalSettings"', page)
        self.assertIn('id="extraKeysSetting"', page)
        self.assertIn('touch-action:none', page)
        self.assertIn('touchScrollStep', page)
        self.assertIn('scrollOnUserInput:false', page)
        self.assertIn('height:var(--dev-viewport-height,100dvh)', page)
        self.assertNotIn('height:calc(100dvh -', page)
        math_helpers = page.split('/* SCROLL_MATH_BEGIN */', 1)[1].split('/* SCROLL_MATH_END */', 1)[0]
        probe = math_helpers + "\nconsole.log(JSON.stringify([touchScrollStep(-40,0,20),touchScrollStep(40,0,20),touchScrollStep(-15,-10,20)]));\n"
        import subprocess
        result = subprocess.run(['node', '-e', probe], capture_output=True, text=True, check=True, timeout=5)
        steps = json.loads(result.stdout)
        self.assertEqual([step['lines'] for step in steps], [-2, 2, -1])
        self.assertEqual([step['remaining'] for step in steps], [0, 0, -5])

    @unittest.skipUnless(dev_terminal.MANAGER.shell, 'Termux Bash/Zsh is unavailable')
    def test_expired_websocket_auth_lease_is_closed_and_requires_a_new_ticket(self):
        sid = self.create()
        _, grant = self.api('/api/dev/tickets', 'POST', {'sessionId': sid})
        with patch.object(dev_terminal, 'AUTH_LEASE', .25):
            sock, response = self.ws_connect(grant['ticket'])
            try:
                self.assertIn(b'101 Switching Protocols', response)
                opcode, payload = self.recv_frame(sock)
                self.assertEqual(json.loads(payload)['type'], 'ready')
                sock.sendall(self.client_frame(1, json.dumps({'type': 'attach', 'cursor': 0}).encode()))
                attached = False
                deadline = time.monotonic() + 3
                while time.monotonic() < deadline and not attached:
                    opcode, payload = self.recv_frame(sock)
                    if opcode == 1:
                        attached = json.loads(payload).get('type') == 'attached'
                self.assertTrue(attached)
                deadline = time.monotonic() + 3
                close_code = None
                while time.monotonic() < deadline and close_code is None:
                    try:
                        opcode, payload = self.recv_frame(sock)
                    except socket.timeout:
                        continue
                    if opcode == 8 and len(payload) >= 2:
                        close_code = struct.unpack('!H', payload[:2])[0]
                self.assertEqual(close_code, 1008)
            finally:
                sock.close()

    def test_websocket_rejects_missing_ticket(self):
        sock, response = self.ws_connect(None)
        self.assertIn(b'403', response)
        sock.close()

    def ws_connect(self, ticket):
        sock = socket.create_connection(('127.0.0.1', self.http.server_port), timeout=4)
        sock.settimeout(.5)
        key = base64.b64encode(os.urandom(16)).decode()
        request = (f'GET /ws/dev HTTP/1.1\r\nHost: {self.host}\r\nOrigin: {self.base}\r\n'
                   'Connection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\n'
                   f'Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Protocol: myforever-dev-v1, ticket.{ticket or ""}\r\n\r\n').encode()
        sock.sendall(request)
        headers = bytearray()
        while not headers.endswith(b'\r\n\r\n'):
            headers.extend(sock.recv(1))
        return sock, bytes(headers)

    @staticmethod
    def client_frame(opcode, payload):
        mask = os.urandom(4)
        size = len(payload)
        if size < 126:
            header = bytes((0x80 | opcode, 0x80 | size))
        else:
            header = bytes((0x80 | opcode, 0x80 | 126)) + struct.pack('!H', size)
        return header + mask + bytes(value ^ mask[index % 4] for index, value in enumerate(payload))

    @staticmethod
    def recv_exact(sock, size):
        data = bytearray()
        deadline = time.monotonic() + 5
        while len(data) < size:
            remaining = deadline - time.monotonic()
            if remaining <= 0 or not select.select([sock], [], [], remaining)[0]:
                raise socket.timeout('timed out waiting for websocket frame')
            chunk = sock.recv(size - len(data))
            if not chunk:
                raise EOFError('websocket closed')
            data.extend(chunk)
        return bytes(data)

    @classmethod
    def recv_frame(cls, sock):
        first, second = cls.recv_exact(sock, 2)
        size = second & 127
        if size == 126:
            size = struct.unpack('!H', cls.recv_exact(sock, 2))[0]
        elif size == 127:
            size = struct.unpack('!Q', cls.recv_exact(sock, 8))[0]
        return first & 15, cls.recv_exact(sock, size)


if __name__ == '__main__':
    unittest.main()


class ConnectionKeepaliveTests(unittest.TestCase):
    def test_state_is_sent_on_change_or_as_a_keepalive(self):
        state = {'id': 'a', 'cwd': '/home', 'sequence': 3}
        self.assertTrue(dev_terminal.state_due(None, state, 0, 100))
        self.assertFalse(dev_terminal.state_due(state, dict(state), 100, 102))
        self.assertTrue(dev_terminal.state_due(state, {**state, 'sequence': 4}, 100, 102))
        self.assertTrue(dev_terminal.state_due(state, dict(state), 100, 100 + dev_terminal.STATE_KEEPALIVE))

    def test_live_tabs_always_renew_the_lease_before_it_lapses(self):
        # The browser answers each server ping with a pong, which renews the lease; two pings fit in one lease.
        self.assertLess(dev_terminal.PING_INTERVAL * 2, dev_terminal.CONTROLLER_LEASE + 1)
        self.assertLess(dev_terminal.CONTROLLER_LEASE, 45)
        self.assertGreater(dev_terminal.PONG_TIMEOUT, dev_terminal.PING_INTERVAL * 3)

    def test_close_frame_is_best_effort_on_a_dead_socket(self):
        left, right = socket.socketpair()
        right.close()
        dev_terminal._try_close(left, 1011)  # must not raise
        left.close()
        left, right = socket.socketpair()
        try:
            dev_terminal._try_close(left, 4002)
            self.assertEqual(right.recv(4), b'\x88\x02' + struct.pack('!H', 4002))
        finally:
            left.close()
            right.close()
