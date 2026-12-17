"""Zero-downtime server restarts ("hand-over").

A restart used to stop server.py and then start a new one, leaving port 8000 closed for several seconds. With a
hand-over the supervisor starts the new server first. Both listen on port 8000 at once (SO_REUSEPORT), the new one
says it is ready by writing a ready file, and only then is the old one asked to stop (SIGTERM). The old server stops
accepting, finishes the requests it is serving (at most DRAIN_SECONDS) and exits. Terminal shells live in the shell
host and are never touched; their browser sockets reconnect to the new server.

Work that must run once per machine (recovering hosted apps) waits for the primary lock, which the old server holds
until it exits. Everything here degrades to the old stop-then-start behaviour when SO_REUSEPORT is unavailable or
MYFOREVER_HANDOVER=0.
"""
import json
import os
import socket
import sys
import tempfile
import time
from pathlib import Path

try:
    import fcntl
except ImportError:  # Windows: no hand-over, no lock
    fcntl = None

READY_ENV = "MYFOREVER_READY_FILE"
DRAIN_SECONDS = max(1.0, min(60.0, float(os.environ.get("MYFOREVER_DRAIN_SECONDS", "15") or 15)))
# Background jobs (AI answers, jobs.py) may run for minutes; the stopping server keeps running until they finish,
# at most this long (the browser waits up to 15 minutes for a job). It no longer holds the port while it waits.
JOB_DRAIN_SECONDS = max(0.0, min(900.0, float(os.environ.get("MYFOREVER_JOB_DRAIN_SECONDS", "600") or 600)))
_lock_handle = None


def state_dir() -> Path:
    return Path(os.environ.get("MYFOREVER_STATE_DIR") or Path.home() / ".local" / "state" / "myforever").expanduser()


def supported() -> bool:
    """True when two server processes can share the port (Linux/Android, macOS) and hand-over is not disabled."""
    if os.environ.get("MYFOREVER_HANDOVER", "1") == "0":
        return False
    return hasattr(socket, "SO_REUSEPORT") and fcntl is not None and sys.platform != "win32"


def enable_reuse_port(sock: socket.socket) -> bool:
    """Let a second server bind the same address while this one still listens. False when the OS refuses."""
    if not supported():
        return False
    try:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEPORT, 1)
        return True
    except OSError:
        return False


# Linux SO_ATTACH_REUSEPORT_CBPF (include/uapi/asm-generic/socket.h); Python's socket module does not export it.
_SO_ATTACH_REUSEPORT_CBPF = 51
_steer_program = None  # kept alive: the kernel copies it, but the buffer must exist during setsockopt


def steer_new_connections(sock: socket.socket) -> bool:
    """Linux only, during a hand-over: send every new connection on the shared port to this (the new) socket.

    Without this the kernel spreads new connections over both sockets, and one that lands in the old server's queue
    in the instant between its last accept and its close is reset (seen on CI). A one-instruction classic BPF program
    attached to the port's SO_REUSEPORT group returns index 1: the newer of the two sockets (sockets are indexed in
    the order they joined). Once the old socket closes the group has one socket, index 1 is out of range and the
    kernel falls back to its normal choice, so the program is harmless afterwards; the next hand-over replaces it.
    Unprivileged. Returns False (and changes nothing) where unsupported."""
    global _steer_program
    if not sys.platform.startswith("linux") or not supported():
        return False
    try:
        import ctypes
        import struct
        # struct sock_filter {u16 code; u8 jt; u8 jf; u32 k}: BPF_RET | BPF_K (0x06) with k = 1.
        program = ctypes.create_string_buffer(struct.pack("HBBI", 0x06, 0, 0, 1))
        # struct sock_fprog {unsigned short len; struct sock_filter *filter} with native alignment.
        fprog = struct.pack("@HP", 1, ctypes.addressof(program))
        sock.setsockopt(socket.SOL_SOCKET, _SO_ATTACH_REUSEPORT_CBPF, fprog)
    except (OSError, ImportError, ValueError):
        return False
    _steer_program = program
    return True


def acquire_primary(block: bool = True) -> bool:
    """Take the machine-wide primary lock (held until this process exits). The previous server keeps it while it
    drains, so run-once work in the new server starts only after the old one is gone."""
    global _lock_handle
    if _lock_handle is not None:
        return True
    if fcntl is None:
        return True
    try:
        directory = state_dir()
        directory.mkdir(parents=True, exist_ok=True, mode=0o700)
        handle = open(directory / "server-primary.lock", "a+")
    except OSError:
        return True  # no state folder: behave like before rather than never running the work
    try:
        fcntl.flock(handle.fileno(), fcntl.LOCK_EX | (0 if block else fcntl.LOCK_NB))
    except OSError:
        handle.close()
        return False
    _lock_handle = handle
    return True


def is_primary() -> bool:
    """True once this process holds the primary lock, that is once no previous server is still running."""
    return _lock_handle is not None or fcntl is None


def write_json(path: Path, data: dict) -> None:
    """Atomic, private JSON write (rename over the old file)."""
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".tmp-", suffix=".json")
    try:
        with os.fdopen(fd, "w") as handle:
            json.dump(data, handle)
        os.chmod(tmp, 0o600)
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def read_json(path: Path) -> dict | None:
    try:
        data = json.loads(Path(path).read_text())
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) else None


def announce_ready() -> None:
    """Called by server.py once it listens: the supervisor waits for this before stopping the previous server."""
    target = os.environ.get(READY_ENV)
    if target:
        try:
            write_json(Path(target), {"pid": os.getpid(), "at": time.time()})
        except OSError:
            pass


def ready_pid(path: Path) -> int | None:
    data = read_json(path)
    pid = data.get("pid") if data else None
    return pid if isinstance(pid, int) else None


def announce_supervisor(pid: int) -> None:
    """The supervisor says it can hand over, so `deploy`/`restart` know to wait for handover.json. An older
    supervisor (before this feature) writes nothing and is restarted the old way."""
    try:
        write_json(state_dir() / "supervisor.json", {"pid": pid, "handover": supported(), "at": time.time()})
    except OSError:
        pass


def result_path() -> Path:
    return state_dir() / "handover.json"


def record_result(outcome: str, message: str, old_pid=None, new_pid=None, seconds=None) -> None:
    """Last restart's outcome, read by `myforever_service.sh deploy` and `restart`. No secrets or content."""
    try:
        write_json(result_path(), {"outcome": outcome, "message": message, "oldPid": old_pid, "newPid": new_pid,
                                   "seconds": seconds, "at": time.time()})
    except OSError:
        pass
