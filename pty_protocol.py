"""Framing shared by the shell host (pty_host.py) and the server (dev_terminal.py).

The two talk over a Unix domain socket in the app's private state directory, never a TCP port. A frame is a 4-byte
big-endian length, one kind byte and the payload:

- ``J``: a UTF-8 JSON object (requests, replies, state, input, resize).
- ``O``: terminal output: an 8-byte big-endian start sequence, then the bytes.

PROTOCOL changes whenever either side's messages change; a server and host with different values never talk, and the
server falls back to in-process shells.
"""
import json
import os
import socket
import stat
import struct
import threading
from pathlib import Path

PROTOCOL = 1
MAX_FRAME = 4 * 1024 * 1024
STATE_DIR = Path.home() / ".local" / "state" / "myforever"
_HEADER = struct.Struct("!IB")
_SEQUENCE = struct.Struct("!Q")


def socket_path():
    """Where the host listens. MYFOREVER_PTY_HOST_SOCKET overrides it (tests)."""
    override = os.environ.get("MYFOREVER_PTY_HOST_SOCKET", "")
    return Path(override) if override else STATE_DIR / "pty-host.sock"


def private_socket(path):
    """True only for a socket owned by this user in a directory no one else can enter or write."""
    try:
        info = os.lstat(path)
        parent = os.lstat(Path(path).parent)
    except OSError:
        return False
    return (stat.S_ISSOCK(info.st_mode) and info.st_uid == os.getuid()
            and parent.st_uid == os.getuid() and not stat.S_IMODE(parent.st_mode) & 0o077)


class Channel:
    """One socket with whole-frame sends (thread-safe) and reads (one reader thread)."""

    def __init__(self, sock):
        self.sock = sock
        self.send_lock = threading.Lock()
        self.closed = False

    def send_json(self, obj):
        self._send(b"J", json.dumps(obj, separators=(",", ":")).encode("utf-8"))

    def send_output(self, start, data):
        self._send(b"O", _SEQUENCE.pack(start) + data)

    def _send(self, kind, payload):
        if len(payload) + 1 > MAX_FRAME:
            raise ValueError("frame too large")
        with self.send_lock:
            self.sock.sendall(_HEADER.pack(len(payload) + 1, kind[0]) + payload)

    def _exact(self, size):
        data = bytearray()
        while len(data) < size:
            part = self.sock.recv(min(size - len(data), 256 * 1024))
            if not part:
                raise EOFError
            data.extend(part)
        return bytes(data)

    def recv(self):
        """("json", dict) or ("output", (start, bytes)). Raises EOFError, OSError or ValueError."""
        size, kind = _HEADER.unpack(self._exact(_HEADER.size))
        if size < 1 or size > MAX_FRAME:
            raise ValueError("invalid frame size")
        payload = self._exact(size - 1)
        if kind == ord("J"):
            value = json.loads(payload.decode("utf-8"))
            if not isinstance(value, dict):
                raise ValueError("invalid message")
            return "json", value
        if kind == ord("O") and len(payload) >= _SEQUENCE.size:
            return "output", (_SEQUENCE.unpack_from(payload)[0], payload[_SEQUENCE.size:])
        raise ValueError("invalid frame kind")

    def close(self):
        self.closed = True
        for action in (lambda: self.sock.shutdown(socket.SHUT_RDWR), self.sock.close):
            try:
                action()
            except OSError:
                pass


def connect(timeout=2.0, path=None):
    """A Channel to a host that speaks PROTOCOL, or None (missing, foreign, unsafe or another version)."""
    target = Path(path) if path else socket_path()
    if not private_socket(target):
        return None
    sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    sock.settimeout(timeout)
    try:
        sock.connect(str(target))
        channel = Channel(sock)
        channel.send_json({"op": "hello", "protocol": PROTOCOL})
        kind, reply = channel.recv()
        if kind != "json" or reply.get("protocol") != PROTOCOL or reply.get("ok") is not True:
            channel.close()
            return None
        channel.hello = reply
        sock.settimeout(None)
        return channel
    except (OSError, EOFError, ValueError):
        sock.close()
        return None
