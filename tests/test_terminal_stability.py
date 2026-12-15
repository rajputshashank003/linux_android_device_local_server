"""Reconnect replay, terminal-mode restore, wake-driven streaming and frame unmasking for dev_terminal."""
import base64
import fcntl
import json
import os
import random
import select
import shutil
import socket
import struct
import tempfile
import termios
import threading
import time
import unittest
from http.server import ThreadingHTTPServer
from types import SimpleNamespace
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import urlopen

import dev_terminal
import test_dev_terminal as base_tests  # helpers only; the module alias keeps its tests from running twice
from server import FileHandler

SHELL = shutil.which("sh")


class HelperTests(unittest.TestCase):
    def test_safe_cut_prefers_the_next_line_start(self):
        buf = bytearray(b"abc\x1b[31mred\x1b[0m\nnext line\n")
        self.assertEqual(buf[dev_terminal.safe_cut(buf, 2):], b"next line\n")

    def test_safe_cut_falls_back_to_an_escape_then_a_character_boundary(self):
        self.assertEqual(dev_terminal.safe_cut(bytearray(b"ab\x1b[Hxy"), 1), 2)
        text = bytearray("ééé".encode())  # two-byte characters, no newline or escape
        cut = dev_terminal.safe_cut(text, 1)
        self.assertEqual(cut, 2)
        self.assertEqual(bytes(text[cut:]).decode(), "éé")

    def test_safe_cut_at_or_past_the_end_is_empty(self):
        self.assertEqual(dev_terminal.safe_cut(bytearray(b"abc"), 10), 3)

    def test_modes_follow_the_stream_and_a_full_reset_clears_them(self):
        modes = dev_terminal.apply_modes({}, b"\x1b[?1049h\x1b[?25l\x1b[?2004;1000h\x1b[?9999h")
        self.assertEqual(modes, {1049: True, 25: False, 2004: True, 1000: True})
        dev_terminal.apply_modes(modes, b"\x1b[?1000l")
        self.assertFalse(modes[1000])
        dev_terminal.apply_modes(modes, b"\x1b[?2004h\x1bc\x1b[?1h")
        self.assertEqual(modes, {1: True})

    def test_mode_prefix_enters_the_alternate_screen_first_and_skips_defaults(self):
        prefix = dev_terminal.mode_prefix({25: False, 1049: True, 2004: True, 7: True, 1000: False})
        self.assertEqual(prefix, b"\x1b[?1049h\x1b[?25l\x1b[?2004h")
        self.assertEqual(dev_terminal.mode_prefix({}), b"")
        self.assertTrue(dev_terminal.in_alt_screen({1047: True}))
        self.assertFalse(dev_terminal.in_alt_screen({1049: False, 25: False}))

    def test_unmask_matches_the_websocket_definition(self):
        rng = random.Random(7)
        for size in (0, 1, 3, 4, 5, 125, 4097, 65536):
            data = bytes(rng.randrange(256) for _ in range(size))
            mask = bytes(rng.randrange(256) for _ in range(4))
            expected = bytes(value ^ mask[index % 4] for index, value in enumerate(data))
            self.assertEqual(dev_terminal.unmask(data, mask), expected, size)


@unittest.skipUnless(SHELL, "a POSIX shell is required")
class SessionBufferTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.session = dev_terminal.Session("admin", SHELL, self.tmp.name)
        self.addCleanup(self.session.terminate)

    def run_until(self, command, marker, timeout=10):
        self.session.write(command.encode())
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if marker in self.session.snapshot(0)[0]:
                return
            time.sleep(0.05)
        self.fail(f"{marker!r} not seen")

    def test_trimmed_buffer_starts_cleanly_and_replays_the_modes_active_there(self):
        with patch.object(dev_terminal, "MAX_BUFFER", 4096):
            self.run_until("printf '\\033[?1049h\\033[?2004h'; i=0; while [ $i -lt 2000 ]; do echo line-$i; i=$((i+1)); done; echo DO''NE\n", b"DONE\r\n")
        self.assertGreater(self.session.base, 0)
        self.assertEqual(self.session.base_modes.get(1049), True)
        self.assertEqual(self.session.base_modes.get(2004), True)
        data, end, start, gap = self.session.replay(0)
        self.assertFalse(gap)  # a fresh page has nothing on screen to lose
        self.assertEqual(start, self.session.base)
        self.assertEqual(end, self.session.sequence)
        prefix = b"\x1b[?1049h\x1b[?2004h"
        self.assertTrue(data.startswith(prefix), data[:40])
        self.assertRegex(data[len(prefix):len(prefix) + 6], rb"^(line-|DONE|\x1b|\$)")  # begins at a line start
        self.assertTrue(self.session.replay(5)[3])  # a client that showed early output did miss some
        data, _, start, gap = self.session.replay(self.session.sequence - 3)
        self.assertFalse(gap)
        self.assertEqual(len(data), 3)  # an in-buffer cursor gets exactly the bytes after it, no prefix

    def test_output_wakes_the_websocket_loop(self):
        self.session.drain_wake()
        self.session.write(b"echo WAKE\n")
        self.assertTrue(select.select([self.session.wake_r], [], [], 3)[0])
        self.session.drain_wake()

    def test_redraw_sends_a_size_change_and_restores_the_size(self):
        self.assertTrue(self.session.resize(30, 100))
        self.assertTrue(self.session.redraw())
        size = lambda: struct.unpack("HHHH", fcntl.ioctl(self.session.fd, termios.TIOCGWINSZ, b"\0" * 8))[:2]
        self.assertEqual(size(), (30, 99))
        deadline = time.monotonic() + 2
        while time.monotonic() < deadline and size() != (30, 100):
            time.sleep(0.02)
        self.assertEqual(size(), (30, 100))

    def test_terminate_closes_the_wake_pipe(self):
        self.session.terminate()
        self.assertEqual((self.session.wake_r, self.session.wake_w), (-1, -1))


@unittest.skipUnless(SHELL, "a POSIX shell is required")
class WebSocketReplayTests(unittest.TestCase):
    """Runs the real WebSocket gateway against a plain POSIX shell (the Termux shell is not needed)."""

    ws_connect = base_tests.DevTerminalTests.ws_connect
    request = base_tests.DevTerminalTests.request
    client_frame = staticmethod(base_tests.DevTerminalTests.client_frame)
    recv_frame = base_tests.DevTerminalTests.recv_frame

    def setUp(self):
        prefix = tempfile.TemporaryDirectory()
        self.addCleanup(prefix.cleanup)
        for patcher in (patch.object(dev_terminal.MANAGER, "shell", SHELL), patch.dict(os.environ, {"PREFIX": prefix.name})):
            patcher.start()
            self.addCleanup(patcher.stop)
        self.http = ThreadingHTTPServer(("127.0.0.1", 0), FileHandler)
        self.http.password = "dev-test-password"
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        self.addCleanup(self.http.server_close)
        self.addCleanup(self.http.shutdown)
        self.host = "127.0.0.1:" + str(self.http.server_port)
        self.base = "http://" + self.host
        self.auth = "Basic " + base64.b64encode(b"admin:dev-test-password").decode()

    def api(self, path, body):
        with urlopen(self.request(path, "POST", body), timeout=5) as response:
            return json.loads(response.read())

    def attach(self, sid, cursor, purpose="connect", **fields):
        sock, response = self.ws_connect(self.api("/api/dev/tickets", {"sessionId": sid, "purpose": purpose})["ticket"])
        self.addCleanup(sock.close)
        self.assertIn(b"101 Switching Protocols", response)
        self.assertEqual(json.loads(self.recv_frame(sock)[1])["type"], "ready")
        sock.sendall(self.client_frame(1, json.dumps({"type": "attach", "cursor": cursor, **fields}).encode()))
        notices, output = [], bytearray()
        while True:
            opcode, payload = self.recv_frame(sock)
            if opcode == 2:
                output.extend(payload[8:])
            elif opcode == 1:
                message = json.loads(payload)
                if message["type"] == "attached":
                    self.attached_message = message
                    return sock, notices, bytes(output), message["sequence"]
                if message["type"] == "notice":
                    notices.append(message)

    def detach(self, sid, sock):
        sock.close()
        session = dev_terminal.MANAGER.get("admin", sid)
        deadline = time.monotonic() + 3
        while time.monotonic() < deadline and session.attached:
            time.sleep(0.05)

    def test_reconnect_after_trimmed_output_is_quiet_for_a_fresh_page_and_resets_a_stale_one(self):
        sid = self.api("/api/dev/sessions", {})["id"]
        self.addCleanup(dev_terminal.MANAGER.close, "admin", sid)
        session = dev_terminal.MANAGER.get("admin", sid)
        with patch.object(dev_terminal, "MAX_BUFFER", 4096):
            session.write(b"printf '\\033[?2004h'; i=0; while [ $i -lt 1500 ]; do echo row-$i; i=$((i+1)); done; echo FLOOD''ED\n")
            deadline = time.monotonic() + 10
            while time.monotonic() < deadline and b"FLOODED\r\n" not in session.snapshot(0)[0]:
                time.sleep(0.05)
        self.assertGreater(session.base, 0)

        fresh, notices, replay, _ = self.attach(sid, 0)
        self.assertEqual(notices, [])  # the old "Earlier output was discarded" warning is gone for a new page
        self.assertTrue(replay.startswith(b"\x1b[?2004h"))
        self.assertIn(b"FLOODED", replay)
        self.detach(sid, fresh)

        stale, notices, replay, _ = self.attach(sid, 10)
        self.assertEqual(len(notices), 1)
        self.assertTrue(notices[0]["reset"])
        self.assertTrue(replay.startswith(b"\x1b[?2004h"))
        self.detach(sid, stale)

    def wait_for_close(self, sock):
        """Reads frames until the server's close frame; returns its status code (or None if the transport just ended)."""
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            try:
                opcode, payload = self.recv_frame(sock)
            except (EOFError, OSError):
                return None
            if opcode == 8:
                return struct.unpack("!H", payload[:2])[0] if len(payload) >= 2 else None
        self.fail("the replaced connection was not closed")

    def test_takeover_moves_control_and_closes_the_old_socket_with_a_distinct_code(self):
        sid = self.api("/api/dev/sessions", {})["id"]
        self.addCleanup(dev_terminal.MANAGER.close, "admin", sid)
        old, _, _, _ = self.attach(sid, 0)
        # An ordinary connect ticket is still refused while the old tab holds the lease.
        with self.assertRaises(HTTPError) as busy:
            self.api("/api/dev/tickets", {"sessionId": sid})
        self.assertEqual(busy.exception.code, 409)
        busy.exception.close()

        started = time.monotonic()
        new, _, _, _ = self.attach(sid, 0, purpose="takeover")
        self.assertEqual(self.wait_for_close(old), dev_terminal.TAKEN_OVER_CODE)
        self.assertLess(time.monotonic() - started, 1.5)  # woken at once, not after the next idle poll

        session = dev_terminal.MANAGER.get("admin", sid)
        self.assertTrue(session.attached)
        marker = b"TAKEN_OK"
        new.sendall(self.client_frame(1, json.dumps({"type": "input", "data": "echo TAKEN''_OK\n"}).encode()))
        seen = bytearray()
        while marker not in seen:
            opcode, payload = self.recv_frame(new)
            if opcode == 2:
                seen.extend(payload[8:])
        self.assertTrue(session.attached)  # the old socket's cleanup did not detach the new controller

    def test_takeover_ticket_is_bound_to_owner_origin_and_session(self):
        store = dev_terminal.TicketStore()
        sid = "A" * 32
        ticket = store.issue("admin", sid, "takeover", "https://files.example")
        self.assertIsNone(store.consume(ticket, "https://attacker.example"))
        self.assertIsNone(store.consume(ticket, "https://files.example", sid, "connect"))
        self.assertEqual(store.consume(ticket, "https://files.example", sid, "takeover")[:3], ("admin", sid, "takeover"))
        with self.assertRaises(ValueError):
            store.issue("admin", sid, "steal", "https://files.example")

    def test_takeover_ticket_needs_the_session_owner(self):
        manager = dev_terminal.TerminalManager()
        sid = "B" * 32
        session = SimpleNamespace(owner="admin", closed=False, attached=True, controller_activity=time.monotonic())
        manager.sessions[sid] = session
        # A real, live session that another owner names: refused exactly like an unknown one.
        with self.assertRaises(ValueError):
            manager.issue("someone-else", sid, "takeover", "https://files.example")
        # The owner may take over a busy shell; a plain connect is still refused while the lease is live.
        self.assertTrue(manager.issue("admin", sid, "takeover", "https://files.example"))
        with self.assertRaises(dev_terminal.ControllerBusy):
            manager.issue("admin", sid, "connect", "https://files.example")
        session.closed = True
        with self.assertRaises(ValueError):
            manager.issue("admin", sid, "takeover", "https://files.example")

    def test_takeover_ticket_is_single_use(self):
        store = dev_terminal.TicketStore()
        sid = "C" * 32
        ticket = store.issue("admin", sid, "takeover", "https://files.example")
        self.assertIsNotNone(store.consume(ticket, "https://files.example", sid, "takeover"))
        self.assertIsNone(store.consume(ticket, "https://files.example", sid, "takeover"))

    def test_session_attach_refuses_a_live_controller_unless_taking_over(self):
        session = dev_terminal.Session.__new__(dev_terminal.Session)
        session.lock = threading.RLock()
        session.closed = False
        session.attached = False
        session.controller = None
        session.controller_activity = 0.0
        session.replaced = dev_terminal.deque(maxlen=8)
        first = session.attach()
        self.assertIsNone(session.attach())
        second = session.attach(takeover=True)
        self.assertNotEqual(first, second)
        self.assertTrue(session.was_replaced(first))
        self.assertFalse(session.was_replaced(second))
        session.detach(first)  # the replaced loop's cleanup must not drop the new controller
        self.assertTrue(session.is_controller(second))

    def test_echo_is_streamed_without_polling_delay(self):
        sid = self.api("/api/dev/sessions", {})["id"]
        self.addCleanup(dev_terminal.MANAGER.close, "admin", sid)
        sock, _, _, _ = self.attach(sid, 0)
        latencies = []
        for index in range(5):
            marker = f"ECHO_{index}_OK".encode()
            sent = time.monotonic()
            sock.sendall(self.client_frame(1, json.dumps({"type": "input", "data": f"echo {marker.decode()}\n"}).encode()))
            seen = bytearray()
            while marker + b"\r\n" not in seen and marker + b"\n" not in seen:
                opcode, payload = self.recv_frame(sock)
                if opcode == 2:
                    seen.extend(payload[8:])
            latencies.append(time.monotonic() - sent)
        # The loop used to poll every 100 ms; output now wakes it at once.
        self.assertLess(sorted(latencies)[2], 0.08, latencies)


    # ---------- Flow control ----------

    def send_json(self, sock, message):
        sock.sendall(self.client_frame(1, json.dumps(message).encode()))

    def read_output(self, sock, seconds, until=None, ack=False):
        """Reads frames for up to `seconds` (or until `until` appears). Returns (output, last sequence, frame ends,
        texts). With `ack`, acknowledges every output frame like the React client."""
        output, ends, texts, last = bytearray(), [], [], None
        deadline = time.monotonic() + seconds
        while time.monotonic() < deadline and not (until and until in output):
            try:
                opcode, payload = self.recv_frame(sock)
            except (TimeoutError, socket.timeout, EOFError):
                continue
            if opcode == 2:
                last = struct.unpack("!Q", payload[:8])[0]
                ends.append((last, len(payload) - 8))
                output.extend(payload[8:])
                if ack:
                    self.send_json(sock, {"type": "ack", "sequence": last})
            elif opcode == 1:
                texts.append(json.loads(payload))
            elif opcode == 8:
                texts.append({"type": "closed", "code": struct.unpack("!H", payload[:2])[0] if len(payload) >= 2 else None})
                break
        return bytes(output), last, ends, texts

    def flow_session(self):
        sid = self.api("/api/dev/sessions", {})["id"]
        self.addCleanup(dev_terminal.MANAGER.close, "admin", sid)
        for name, value in (("FLOW_HIGH", 16 * 1024), ("FLOW_LOW", 4 * 1024)):
            patcher = patch.object(dev_terminal, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)
        return sid, dev_terminal.MANAGER.get("admin", sid)

    def test_flow_control_pauses_output_until_the_client_acknowledges_it(self):
        sid, session = self.flow_session()
        sock, _, _, start = self.attach(sid, 0, flow=True)
        self.assertIs(self.attached_message.get("flow"), True)
        self.send_json(sock, {"type": "ack", "sequence": start})
        session.write(b"i=0; while [ $i -lt 3000 ]; do echo flow-line-$i-padding-padding-padding; i=$((i+1)); done; echo FLOW''DONE\n")
        # Without acks the server stops at the window, although the shell keeps producing output.
        unacked, last, _, _ = self.read_output(sock, 1.5)
        self.assertGreater(session.sequence - start, 64 * 1024)
        self.assertLessEqual(last - start, dev_terminal.FLOW_HIGH)
        # The socket stays fully alive while paused: heartbeats are answered and input is accepted.
        self.send_json(sock, {"type": "heartbeat", "at": 7})
        _, _, _, texts = self.read_output(sock, 1.0, until=None)
        self.assertIn({"type": "heartbeat", "at": 7}, [t for t in texts if t.get("type") == "heartbeat"])
        # Acknowledging resumes; everything arrives in order, with no gap and nothing lost.
        self.send_json(sock, {"type": "ack", "sequence": last})
        rest, end, ends, _ = self.read_output(sock, 15, until=b"FLOWDONE", ack=True)
        self.assertIn(b"FLOWDONE", rest)
        previous = last
        for frame_end, size in ends:
            self.assertEqual(frame_end - size, previous)
            previous = frame_end
        self.assertEqual(len(unacked) + len(rest), end - start)

    def test_clients_without_flow_control_are_not_throttled(self):
        sid, session = self.flow_session()
        sock, _, _, start = self.attach(sid, 0)  # the classic page and older tabs never ask for flow control
        self.assertNotIn("flow", self.attached_message)
        session.write(b"i=0; while [ $i -lt 2000 ]; do echo plain-line-$i-padding-padding; i=$((i+1)); done; echo PLAIN''DONE\n")
        output, end, _, _ = self.read_output(sock, 15, until=b"PLAINDONE")
        self.assertIn(b"PLAINDONE", output)
        self.assertGreater(end - start, dev_terminal.FLOW_HIGH)

    def test_invalid_acknowledgements_are_ignored_and_never_close_the_terminal(self):
        sid, session = self.flow_session()
        sock, _, _, start = self.attach(sid, 0, flow=True)
        for bad in ("12", True, -5, 1.5, None, 10**12, start - 1):
            self.send_json(sock, {"type": "ack", "sequence": bad})
        self.send_json(sock, {"type": "input", "data": "echo STILL''_OPEN\n"})
        output, _, _, texts = self.read_output(sock, 5, until=b"STILL_OPEN", ack=True)
        self.assertIn(b"STILL_OPEN", output)
        self.assertNotIn("closed", [text.get("type") for text in texts])
        # A client that did not ask for flow control may send an ack without being disconnected either.
        self.detach(sid, sock)
        plain, _, _, _ = self.attach(sid, 0)
        self.send_json(plain, {"type": "ack", "sequence": 1})
        self.send_json(plain, {"type": "input", "data": "echo PLAIN''_OPEN\n"})
        output, _, _, texts = self.read_output(plain, 5, until=b"PLAIN_OPEN")
        self.assertIn(b"PLAIN_OPEN", output)

    def test_flow_window_helpers(self):
        high, low = dev_terminal.FLOW_HIGH, dev_terminal.FLOW_LOW
        self.assertEqual(dev_terminal.flow_allowance(100, 100, False), (high, False))
        self.assertEqual(dev_terminal.flow_allowance(high, 0, False), (0, True))
        self.assertEqual(dev_terminal.flow_allowance(low + 1, 0, True), (0, True))  # stays paused until LOW
        self.assertEqual(dev_terminal.flow_allowance(low, 0, True), (high - low, False))
        self.assertEqual(dev_terminal.limit_output(b"\x1b[?2004habcdef", 10, 16, 4), (b"\x1b[?2004habcd", 14))
        self.assertEqual(dev_terminal.limit_output(b"abc", 0, 3, None), (b"abc", 3))

    def test_flow_control_blocks_the_shell_instead_of_trimming_output_away(self):
        # Regression (review): a paused viewer used to fall behind the 1 MiB buffer, and the server then reset the
        # screen with a "Reconnected" notice although nothing had disconnected.
        sid, session = self.flow_session()
        sock, _, _, start = self.attach(sid, 0, flow=True)
        session.write(b"i=0; while [ $i -lt 40000 ]; do echo backpressure-line-$i-padding-padding-padding; i=$((i+1)); done; echo BACK''DONE\n")
        time.sleep(2.0)  # no acks: the shell must block rather than run ahead by more than the buffer
        self.assertLess(session.sequence - start, dev_terminal.MAX_BUFFER + 64 * 1024)
        output, end, ends, texts = self.read_output(sock, 60, until=b"BACKDONE", ack=True)
        self.assertIn(b"BACKDONE", output)
        self.assertNotIn(True, [text.get("reset") for text in texts], [t for t in texts if t.get("type") == "notice"])
        self.assertGreater(end - start, dev_terminal.MAX_BUFFER)  # more than the buffer went through, nothing lost
        previous = start
        for frame_end, size in ends:
            self.assertEqual(frame_end - size, previous)
            previous = frame_end

    def test_a_large_attach_replay_does_not_leave_output_paused(self):
        # Regression (review): acks for the replay are sent before the client sees `attached` and were dropped.
        sid, session = self.flow_session()
        session.write(b"i=0; while [ $i -lt 2000 ]; do echo replay-line-$i-padding-padding-padding; i=$((i+1)); done\n")
        deadline = time.monotonic() + 10
        while session.sequence < 3 * dev_terminal.FLOW_HIGH and time.monotonic() < deadline:
            time.sleep(0.05)
        self.assertGreater(session.sequence, dev_terminal.FLOW_HIGH)
        sock, _, replay, _ = self.attach(sid, 0, flow=True)  # this client never acks
        self.assertGreater(len(replay), dev_terminal.FLOW_HIGH)
        session.write(b"echo AFTER''_REPLAY\n")
        output, _, _, _ = self.read_output(sock, 5, until=b"AFTER_REPLAY")
        self.assertIn(b"AFTER_REPLAY", output)

    def test_takeover_reaches_a_paused_viewer_at_once(self):
        sid, session = self.flow_session()
        sock, _, _, _ = self.attach(sid, 0, flow=True)
        session.write(b"i=0; while [ $i -lt 4000 ]; do echo paused-line-$i-padding-padding; i=$((i+1)); done\n")
        self.read_output(sock, 1.0)  # now paused (no acks)
        started = time.monotonic()
        self.attach(sid, 0, purpose="takeover")
        _, _, _, texts = self.read_output(sock, 3.0, until=None)
        closes = [text for text in texts if text.get("type") == "closed"]
        self.assertEqual(closes and closes[0]["code"], dev_terminal.TAKEN_OVER_CODE if hasattr(dev_terminal, "TAKEN_OVER_CODE") else 4004)
        self.assertLess(time.monotonic() - started, 0.8)  # without watching the wake pipe it waited for the 1 s select

    # ---------- Auth lease renewal (regression: working terminals were closed with 1008) ----------

    def test_renewal_tickets_are_not_starved_by_reconnect_bursts(self):
        store = dev_terminal.TicketStore()
        sid = "D" * 32
        for _ in range(30):
            store.issue("admin", sid, "connect", "https://files.example")
        with self.assertRaises(RuntimeError):
            store.issue("admin", sid, "takeover", "https://files.example")  # connect and takeover share a budget
        self.assertTrue(store.issue("admin", sid, "reauth", "https://files.example"))

    def test_server_asks_an_opted_in_client_to_renew_before_the_lease_ends(self):
        sid = self.api("/api/dev/sessions", {})["id"]
        self.addCleanup(dev_terminal.MANAGER.close, "admin", sid)
        lease = 8
        for name, value in (("AUTH_LEASE", lease), ("RENEW_HINT", lease - 1)):
            patcher = patch.object(dev_terminal, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)
        sock, _, _, _ = self.attach(sid, 0, renew=True)
        attached_at = time.monotonic()
        _, _, _, texts = self.read_output(sock, 2.0)
        self.assertEqual(texts.count({"type": "renew"}), 1)  # asked once per lease, not on every loop
        ticket = self.api("/api/dev/tickets", {"sessionId": sid, "purpose": "reauth"})["ticket"]
        self.send_json(sock, {"type": "reauth", "ticket": ticket})
        # Half a second after the original lease would have ended, the socket still answers.
        time.sleep(max(0.0, attached_at + lease + 0.5 - time.monotonic()))
        self.send_json(sock, {"type": "heartbeat", "at": 99})
        seen = []
        while {"type": "heartbeat", "at": 99} not in seen and "closed" not in [text.get("type") for text in seen]:
            seen.extend(self.read_output(sock, 0.5)[3])
        self.assertIn({"type": "authorized"}, seen)
        self.assertIn({"type": "heartbeat", "at": 99}, seen)
        types = [text.get("type") for text in seen]
        # (A read can block past the renewed lease too; only a close before the answer would be a failure.)
        if "closed" in types:
            self.assertLess(seen.index({"type": "heartbeat", "at": 99}), types.index("closed"), seen)

    def test_clients_that_did_not_opt_in_get_no_renewal_hint(self):
        sid = self.api("/api/dev/sessions", {})["id"]
        self.addCleanup(dev_terminal.MANAGER.close, "admin", sid)
        for name, value in (("AUTH_LEASE", 30), ("RENEW_HINT", 29)):
            patcher = patch.object(dev_terminal, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)
        sock, _, _, _ = self.attach(sid, 0)
        _, _, _, texts = self.read_output(sock, 2.0)
        self.assertNotIn({"type": "renew"}, texts)

if __name__ == "__main__":
    unittest.main()
