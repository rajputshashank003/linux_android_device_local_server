import fcntl
import os
import threading
import time
import unittest
from collections import deque
from unittest.mock import patch

import dev_terminal


def queue_session(fd):
    """A Session with only the input-queue state, writing to `fd` instead of a real PTY."""
    session = object.__new__(dev_terminal.Session)
    session.fd = fd
    session.closed = False
    session.activity = 0.0
    session.pending = deque()
    session.pending_bytes = 0
    session.input_ready = threading.Condition(threading.Lock())
    session.writer = None
    return session


class TerminalInputQueueTests(unittest.TestCase):
    def setUp(self):
        self.read_fd, self.write_fd = os.pipe()
        fcntl.fcntl(self.write_fd, fcntl.F_SETFL, fcntl.fcntl(self.write_fd, fcntl.F_GETFL) | os.O_NONBLOCK)

    def tearDown(self):
        for fd in (self.read_fd, self.write_fd):
            try:
                os.close(fd)
            except OSError:
                pass

    def read_all(self, expected, delay):
        received = bytearray()
        time.sleep(delay)
        while len(received) < expected:
            received.extend(os.read(self.read_fd, 65536))
        return bytes(received)

    def test_large_paste_to_a_slow_reader_is_delivered_in_order(self):
        """Regression: writes used to give up after 2 s of a full PTY buffer and drop the rest of the paste."""
        session = queue_session(self.write_fd)
        payload = b''.join(f'line {index:06d}\n'.encode() for index in range(200_000))  # ~2.4 MB
        chunks = [payload[offset:offset + 16384] for offset in range(0, len(payload), 16384)]
        result = {}
        reader = threading.Thread(target=lambda: result.setdefault('data', self.read_all(len(payload), 2.5)))
        reader.start()
        self.assertTrue(all(session.write(chunk) for chunk in chunks), 'queueing must not block or refuse')
        reader.join(30)
        self.assertEqual(result.get('data'), payload)
        deadline = time.monotonic() + 5
        while session.pending_input() and time.monotonic() < deadline:
            time.sleep(0.01)
        self.assertEqual(session.pending_input(), 0)
        session.closed = True

    def test_write_refuses_only_when_closed_or_queue_full(self):
        session = queue_session(self.write_fd)
        with patch.object(dev_terminal, 'MAX_PENDING_INPUT', 10):
            session.writer = object()  # keep the queue from draining so the bound is observable
            self.assertTrue(session.write(b'12345'))
            self.assertTrue(session.write(b'67890'))
            self.assertFalse(session.write(b'x'))
        session.closed = True
        self.assertFalse(session.write(b'after close'))

    def test_limits_allow_large_messages_and_wide_terminals(self):
        self.assertGreaterEqual(dev_terminal.MAX_INPUT, 64 * 1024)
        self.assertGreater(dev_terminal.MAX_FRAME, dev_terminal.MAX_INPUT * 2)
        self.assertGreaterEqual(dev_terminal.MAX_BUFFER, 1024 * 1024)


if __name__ == '__main__':
    unittest.main()
