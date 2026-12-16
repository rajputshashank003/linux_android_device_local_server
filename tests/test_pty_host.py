"""Shell host (pty_host.py): shells survive a server restart, with the server mirroring their output."""
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import dev_terminal
import pty_protocol

ROOT = Path(__file__).resolve().parents[1]
BASH = shutil.which('bash') or '/bin/bash'


def wait_until(check, timeout=10.0):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        value = check()
        if value:
            return value
        time.sleep(0.05)
    raise AssertionError('condition not met in time')


@unittest.skipUnless(os.path.exists(BASH) and hasattr(socket, 'AF_UNIX'), 'bash and Unix sockets are required')
class ShellHostTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        base = Path(self.temp.name)
        self.home = base / 'home'
        self.home.mkdir()
        prefix = base / 'prefix'
        (prefix / 'bin').mkdir(parents=True)
        # termux_shell() accepts only bash or zsh inside $PREFIX/bin; a wrapper runs the system shell (macOS refuses
        # to run a copied system binary).
        (prefix / 'bin' / 'bash').write_text('#!/bin/sh\nexec /bin/sh "$@"\n')
        os.chmod(prefix / 'bin' / 'bash', 0o755)
        sock_dir = base / 'run'
        sock_dir.mkdir(mode=0o700)
        self.sock = sock_dir / 'pty-host.sock'
        self.env = {'HOME': str(self.home), 'PREFIX': str(prefix), 'PATH': os.environ.get('PATH', ''),
                    'MYFOREVER_PTY_HOST_SOCKET': str(self.sock), 'LANG': 'C'}
        self.patches = [patch.dict(os.environ, {'MYFOREVER_PTY_HOST_SOCKET': str(self.sock), 'MYFOREVER_PTY_HOST': '1'})]
        for item in self.patches:
            item.start()
        self.host = None
        self.start_host()

    def tearDown(self):
        self.stop_host()
        for item in reversed(self.patches):
            item.stop()
        self.temp.cleanup()

    def start_host(self):
        self.host = subprocess.Popen([sys.executable, '-u', str(ROOT / 'pty_host.py')], cwd=ROOT, env=self.env,
                                     stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        wait_until(lambda: pty_protocol.connect(timeout=0.5) is not None)

    def stop_host(self, kill=False):
        if self.host is None:
            return
        (self.host.kill if kill else self.host.terminate)()
        self.host.wait(10)
        self.host.stdout.close()
        self.host = None

    def open_session(self):
        reply = dev_terminal.host_request({'op': 'create', 'owner': 'admin'})
        self.assertTrue(reply and reply['ok'], reply)
        return dev_terminal.RemoteSession.open('admin', reply['session'])

    def output(self, session, cursor=0):
        return session.replay(cursor)[0].decode('utf-8', 'replace')

    def test_input_and_output_go_through_the_host(self):
        session = self.open_session()
        try:
            self.assertTrue(session.write(b'echo host-$((40+2))\n'))
            wait_until(lambda: 'host-42' in self.output(session))
            self.assertTrue(session.resize(30, 100))
            self.assertEqual(session.state()['state'], 'running')
        finally:
            session.terminate()
        listed = dev_terminal.host_request({'op': 'list'})
        self.assertNotIn(session.id, [item['id'] for item in listed['sessions']])

    def test_shell_survives_a_server_restart_and_output_continues_in_sequence(self):
        session = self.open_session()
        session.write(b'echo before-restart\n')
        wait_until(lambda: 'before-restart' in self.output(session))
        cursor = session.sequence
        session.disconnect()  # the old server process stops mirroring; the shell keeps running
        manager = dev_terminal.TerminalManager()
        try:
            adopted = wait_until(lambda: manager.sessions.get(session.id))
            wait_until(lambda: adopted.sequence >= cursor)
            self.assertIn('before-restart', self.output(adopted))
            adopted.write(b'echo after-restart\n')
            wait_until(lambda: 'after-restart' in self.output(adopted, cursor))
            data, end, start, gap = adopted.replay(cursor)
            self.assertEqual((start, gap), (cursor, False))  # a browser at `cursor` resumes exactly where it was
        finally:
            manager.stop_event.set()
            for item in list(manager.sessions.values()):
                item.terminate()

    def test_host_exit_ends_the_mirrored_session(self):
        session = self.open_session()
        self.stop_host(kill=True)
        wait_until(lambda: session.closed)
        self.assertEqual(session.state()['state'], 'exited')
        session.terminate(host=False)

    def test_regression_a_second_subscriber_does_not_kill_the_shell(self):
        # Another same-user client (or a second server) subscribing evicts this mirror. The server must stop
        # mirroring without telling the host to close the shell, which would end it for everyone.
        session = self.open_session()
        other = dev_terminal.RemoteSession.open('admin', dict(session.host_state))
        try:
            wait_until(lambda: session.closed)
            self.assertTrue(session.lost)
            session.terminate()  # what the sweeper does with a closed session
            listed = dev_terminal.host_request({'op': 'list'})
            self.assertIn(session.id, [item['id'] for item in listed['sessions']])
            other.write(b'echo still-$((6*7))\n')
            wait_until(lambda: 'still-42' in self.output(other))
        finally:
            other.terminate()

    def test_regression_a_mirror_that_fails_to_open_does_not_leave_a_shell_in_the_host(self):
        manager = dev_terminal.TerminalManager()
        manager.stop_event.set()
        with patch.object(dev_terminal.RemoteSession, 'open', side_effect=RuntimeError('no output')):
            with self.assertRaises(RuntimeError):
                manager._new_session('admin', str(self.home))
        listed = dev_terminal.host_request({'op': 'list'})
        self.assertEqual([item for item in listed['sessions'] if item['state'] != 'exited'], [])

    def test_regression_a_restarted_server_lists_surviving_shells_on_the_first_request(self):
        session = self.open_session()
        session.disconnect()
        manager = dev_terminal.TerminalManager()
        try:
            # No waiting here: the first list after a restart must already include the shell (else the page opens a new one).
            self.assertIn(session.id, [item['id'] for item in manager.list('admin')])
        finally:
            manager.stop_event.set()
            for item in list(manager.sessions.values()):
                item.terminate()

    def test_server_shutdown_does_not_report_the_shell_as_exited(self):
        session = self.open_session()
        session.disconnect()
        self.assertTrue(session.closed)
        self.assertEqual(session.state()['state'], 'running')  # the browser reconnects instead of showing "exited"
        listed = dev_terminal.host_request({'op': 'list'})
        self.assertIn(session.id, [item['id'] for item in listed['sessions']])
        dev_terminal.host_request({'op': 'close', 'id': session.id})

    def test_shell_exit_is_reported(self):
        session = self.open_session()
        session.write(b'exit 3\n')
        wait_until(lambda: session.closed)
        self.assertEqual(session.exit_code, 3)
        session.terminate()

    def test_manager_reports_persistent_sessions_only_with_a_host(self):
        manager = dev_terminal.TerminalManager()
        manager.stop_event.set()
        self.assertTrue(manager.persistent())
        with patch.dict(os.environ, {'MYFOREVER_PTY_HOST': '0'}):
            self.assertFalse(manager.persistent())
            self.assertIsNone(dev_terminal.host_request({'op': 'list'}))

    def test_a_second_host_leaves_the_first_in_charge(self):
        second = subprocess.run([sys.executable, str(ROOT / 'pty_host.py')], cwd=ROOT, env=self.env,
                                capture_output=True, text=True, timeout=20)
        self.assertIn('already running', second.stdout)
        self.assertIsNotNone(pty_protocol.connect(timeout=1))

    def test_a_stale_socket_file_is_replaced(self):
        self.stop_host(kill=True)
        self.assertTrue(self.sock.exists())  # a killed host leaves its socket file behind
        self.start_host()
        self.assertIsNotNone(pty_protocol.connect(timeout=1))

    def test_socket_is_private(self):
        self.assertEqual(self.sock.stat().st_mode & 0o777, 0o600)
        self.assertTrue(pty_protocol.private_socket(self.sock))

    def test_another_protocol_version_is_refused(self):
        with patch.object(pty_protocol, 'PROTOCOL', 99):
            self.assertIsNone(pty_protocol.connect(timeout=1))


class SocketSafetyTests(unittest.TestCase):
    def test_unsafe_or_foreign_paths_are_refused(self):
        with tempfile.TemporaryDirectory() as temp:
            open_dir = Path(temp) / 'open'
            open_dir.mkdir()
            os.chmod(open_dir, 0o777)
            path = open_dir / 's.sock'
            server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            server.bind(str(path))
            try:
                self.assertFalse(pty_protocol.private_socket(path))  # others could replace it
                self.assertIsNone(pty_protocol.connect(timeout=0.5, path=path))
            finally:
                server.close()
            regular = Path(temp) / 'file'
            regular.write_text('x')
            os.chmod(temp, 0o700)
            self.assertFalse(pty_protocol.private_socket(regular))  # not a socket
            self.assertFalse(pty_protocol.private_socket(Path(temp) / 'missing'))


if __name__ == '__main__':
    unittest.main()


class SupervisorHostTests(unittest.TestCase):
    def test_disabled_or_missing_host_is_not_started(self):
        import lan_host
        with patch.dict(os.environ, {'MYFOREVER_PTY_HOST': '0'}), patch.object(lan_host.subprocess, 'Popen') as popen:
            self.assertIsNone(lan_host.start_pty_host())
        popen.assert_not_called()

    def test_an_answering_host_is_kept_not_replaced(self):
        import lan_host
        with patch.object(lan_host, 'running_pty_host_pid', return_value=4321), \
                patch.object(lan_host.subprocess, 'Popen') as popen:
            self.assertIsNone(lan_host.start_pty_host())
        popen.assert_not_called()

    def test_started_host_gets_no_server_secrets(self):
        import lan_host
        fake = type('P', (), {'pid': 77, 'returncode': None, 'poll': lambda self: None})()
        with patch.dict(os.environ, {'TERMUX_SERVER_PASSWORD': 'pw', 'OPENROUTER_API_KEY': 'k', 'MYFOREVER_PTY_HOST': '1'}), \
                patch.object(lan_host, 'running_pty_host_pid', side_effect=[None, 77]), \
                patch.object(lan_host.subprocess, 'Popen', return_value=fake) as popen:
            self.assertIs(lan_host.start_pty_host(), fake)
        env = popen.call_args.kwargs['env']
        self.assertNotIn('TERMUX_SERVER_PASSWORD', env)
        self.assertNotIn('OPENROUTER_API_KEY', env)
        self.assertTrue(popen.call_args.kwargs['start_new_session'])
