"""Shell host: owns the terminal shells (PTYs) so they survive server restarts.

lan_host.py starts this next to server.py. The server (dev_terminal.py) keeps tickets, controller leases, auth,
flow-control acks and the browser WebSocket; this process keeps only the shells, their 1 MiB output buffers with
sequence numbers and terminal modes. After a server restart the server lists the sessions here, mirrors each buffer,
and browsers resume from their last sequence number.

It listens only on a Unix domain socket (pty_protocol.socket_path(), mode 0600 in a 0700 directory), never a TCP port.
Stopping it (myforever_service.sh stop, or a deploy that changes this file) ends every shell.
"""
import os
import select
import signal
import socket
import sys
import threading
import time

# The host never runs a terminal gateway of its own (dev_terminal would otherwise look for a host: this one).
os.environ["MYFOREVER_PTY_HOST"] = "0"
# ...and dev_terminal's server-side manager stays idle here: no sweeper thread, no activity log lines.
os.environ["MYFOREVER_IN_PTY_HOST"] = "1"

import dev_terminal  # noqa: E402
import pty_protocol  # noqa: E402

STATE_INTERVAL = 1.0
# A shell that exited is kept this long for a server that is restarting, so it can still show the final output.
EXITED_KEEP_SECONDS = 600
SESSIONS = {}
SUBSCRIBERS = {}
LOCK = threading.Lock()
STOP = threading.Event()


def session_state(session):
    state = session.state()
    try:
        foreground = os.tcgetpgrp(session.fd) if session.fd >= 0 else -1
    except OSError:
        foreground = -1
    state.update(owner=session.owner, pid=session.pid, foreground=foreground, exitCode=session.exit_code,
                 rows=session.rows, cols=session.cols)
    state.pop("connected", None)  # the server owns controller state
    return state


def _peer_allowed(sock):
    """On Linux, accept only processes of this user (the directory mode already keeps others out)."""
    option = getattr(socket, "SO_PEERCRED", None)
    if option is None:
        return True
    try:
        import struct
        _pid, uid, _gid = struct.unpack("3i", sock.getsockopt(socket.SOL_SOCKET, option, struct.calcsize("3i")))
        return uid == os.getuid()
    except OSError:
        return False


def create(owner):
    shell = dev_terminal.termux_shell()
    if not shell or not os.path.isdir(os.environ.get("PREFIX", "")):
        raise RuntimeError("Termux shell is unavailable")
    cwd = os.path.expanduser("~")
    if not os.path.isdir(cwd):
        raise RuntimeError("Termux home directory is unavailable")
    with LOCK:
        _prune_locked()
        if sum(not s.closed for s in SESSIONS.values()) >= dev_terminal.MAX_SESSIONS:
            raise RuntimeError("Terminal session limit reached; close an unused session first")
        session = dev_terminal.Session(owner, shell, cwd)
        session.exited_at = None
        SESSIONS[session.id] = session
    return session_state(session)


def close(sid):
    with LOCK:
        session = SESSIONS.pop(sid, None)
        subscriber = SUBSCRIBERS.pop(sid, None)
    if subscriber is not None:
        subscriber.close()
    if session is not None:
        session.terminate()
    return session is not None


def _prune_locked():
    now = time.monotonic()
    for sid, session in list(SESSIONS.items()):
        if session.closed:
            exited = getattr(session, "exited_at", None) or now
            session.exited_at = exited
            if now - exited >= EXITED_KEEP_SECONDS and sid not in SUBSCRIBERS:
                SESSIONS.pop(sid, None)
                session.terminate()


def _snapshot_locked(session):
    return ({"type": "snapshot", "base": session.base, "sequence": session.sequence,
             "baseModes": {str(k): v for k, v in session.base_modes.items()}},
            session.base, bytes(session.buffer))


def _stream(channel, session):
    """Send a snapshot, then output as it arrives, state changes and finally `exit`.
    Data is copied under the session lock and sent after it is released, so a slow reader never stalls the shell."""
    with session.lock:
        header, start, data = _snapshot_locked(session)
        sent = session.sequence
    channel.send_json({**header, "session": session_state(session)})
    channel.send_output(start, data)
    last_state, last_state_at = None, 0.0
    while not STOP.is_set() and not channel.closed:
        wake = session.wake_r
        try:
            select.select([wake] if wake >= 0 else [], [], [], 0.5)
        except (OSError, ValueError):
            pass
        if channel.closed:
            # Replaced by a newer subscriber: leave the wake-ups (and the output) to its stream.
            return
        if wake >= 0:
            session.drain_wake()
        snapshot = chunk = None
        with session.lock:
            if sent < session.base:
                # The host trimmed output the server never received: send a fresh snapshot.
                snapshot = _snapshot_locked(session)
                sent = session.sequence
            elif session.sequence > sent:
                chunk = (sent, bytes(session.buffer[sent - session.base:]))
                sent = session.sequence
            closed = session.closed
        if snapshot is not None:
            header, start, data = snapshot
            channel.send_json({**header, "session": session_state(session)})
            channel.send_output(start, data)
        elif chunk is not None:
            channel.send_output(*chunk)
        now = time.monotonic()
        if now - last_state_at >= STATE_INTERVAL or closed:
            state = session_state(session)
            if state != last_state:
                channel.send_json({"type": "state", "session": state})
                last_state = state
            last_state_at = now
        if closed:
            with session.lock:
                done = sent >= session.sequence
            if done:
                channel.send_json({"type": "exit", "exitCode": _exit_code(session)})
                return


def _exit_code(session, timeout=1.0):
    """The shell's exit status. Its output can end a moment before the process is reaped, so wait briefly."""
    deadline = time.monotonic() + timeout
    while session.exit_code is None and not session.reaped and time.monotonic() < deadline:
        try:
            got, status = os.waitpid(session.pid, os.WNOHANG)
        except (ChildProcessError, OSError):
            break
        if got:
            with session.lock:
                session.exit_code = os.waitstatus_to_exitcode(status)
                session.reaped = True
            break
        time.sleep(0.05)
    return session.exit_code


def _apply(session, message):
    kind = message.get("type")
    if kind == "input":
        value = message.get("data")
        if isinstance(value, str) and len(value) <= dev_terminal.MAX_INPUT * 4:
            session.write(value.encode("utf-8"))
    elif kind == "resize":
        rows, cols = message.get("rows"), message.get("cols")
        if isinstance(rows, int) and isinstance(cols, int):
            session.resize(rows, cols)
    elif kind == "redraw":
        session.redraw()
    elif kind == "flow":
        cursor = message.get("cursor")
        if message.get("active") is True and isinstance(cursor, int):
            session.hold_output("server", cursor)
        else:
            session.release_output("server")


def _subscribe(channel, sid):
    with LOCK:
        session = SESSIONS.get(sid)
        previous = SUBSCRIBERS.pop(sid, None)
        if session is not None:
            SUBSCRIBERS[sid] = channel
    if previous is not None:
        previous.close()
    if session is None:
        channel.send_json({"type": "missing"})
        return
    sender = threading.Thread(target=_stream_safely, args=(channel, session), name="pty-host-stream", daemon=True)
    sender.start()
    try:
        while True:
            kind, message = channel.recv()
            if kind == "json":
                _apply(session, message)
    except (OSError, EOFError, ValueError):
        pass
    finally:
        with LOCK:
            current = SUBSCRIBERS.get(sid) is channel
            if current:
                SUBSCRIBERS.pop(sid, None)
        # A replaced subscriber must not clear the flow-control hold of the one that replaced it.
        if current:
            session.release_output("server")
        channel.close()


def _stream_safely(channel, session):
    try:
        _stream(channel, session)
    except (OSError, ValueError):
        channel.close()


def handle(sock):
    channel = pty_protocol.Channel(sock)
    try:
        if not _peer_allowed(sock):
            return
        kind, hello = channel.recv()
        if kind != "json" or hello.get("op") != "hello":
            return
        if hello.get("protocol") != pty_protocol.PROTOCOL:
            channel.send_json({"ok": False, "protocol": pty_protocol.PROTOCOL, "error": "protocol mismatch"})
            return
        channel.send_json({"ok": True, "protocol": pty_protocol.PROTOCOL, "pid": os.getpid()})
        while True:
            kind, request = channel.recv()
            if kind != "json":
                return
            op = request.get("op")
            if op == "subscribe":
                sid = request.get("id")
                if isinstance(sid, str):
                    _subscribe(channel, sid)
                return
            try:
                if op == "create":
                    owner = request.get("owner")
                    if not isinstance(owner, str) or not owner:
                        raise ValueError("owner required")
                    channel.send_json({"ok": True, "session": create(owner)})
                elif op == "list":
                    with LOCK:
                        _prune_locked()
                        sessions = list(SESSIONS.values())
                    channel.send_json({"ok": True, "sessions": [session_state(s) for s in sessions]})
                elif op == "close":
                    channel.send_json({"ok": True, "closed": close(request.get("id"))})
                else:
                    channel.send_json({"ok": False, "error": "unknown operation"})
            except (RuntimeError, ValueError, OSError) as exc:
                channel.send_json({"ok": False, "error": str(exc)[:300]})
    except (OSError, EOFError, ValueError):
        pass
    finally:
        channel.close()


def _listener(path):
    """Bind the private socket. Returns None when another host already answers there."""
    directory = path.parent
    directory.mkdir(parents=True, exist_ok=True)
    os.chmod(directory, 0o700)
    if os.path.lexists(path):
        existing = pty_protocol.connect(timeout=1.0, path=path)
        if existing is not None:
            existing.close()
            return None
        os.unlink(path)  # a stale socket from a host that was killed
    server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    old_mask = os.umask(0o177)
    try:
        server.bind(str(path))
    finally:
        os.umask(old_mask)
    os.chmod(path, 0o600)
    server.listen(16)
    return server


def shutdown(_signum=None, _frame=None):
    STOP.set()


def main():
    path = pty_protocol.socket_path()
    server = _listener(path)
    if server is None:
        print("A shell host is already running; leaving it in charge.", flush=True)
        return 0
    signal.signal(signal.SIGTERM, shutdown)
    signal.signal(signal.SIGINT, shutdown)
    signal.signal(signal.SIGHUP, signal.SIG_IGN)  # the server restarting must never hang up the shells
    print(f"Shell host ready (protocol {pty_protocol.PROTOCOL}, pid {os.getpid()}).", flush=True)
    server.settimeout(1.0)
    try:
        while not STOP.is_set():
            try:
                sock, _ = server.accept()
            except socket.timeout:
                with LOCK:
                    _prune_locked()
                continue
            except OSError:
                if STOP.is_set():
                    break
                time.sleep(0.2)
                continue
            sock.settimeout(None)
            threading.Thread(target=handle, args=(sock,), name="pty-host-client", daemon=True).start()
    finally:
        server.close()
        try:
            os.unlink(path)
        except OSError:
            pass
        with LOCK:
            sessions = list(SESSIONS.values())
            SESSIONS.clear()
        for session in sessions:
            session.terminate()
        print("Shell host stopped; its shells were closed.", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
