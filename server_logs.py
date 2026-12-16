"""Private, rotating MyForever activity and component-log reader.

Requests never wait on the disk: `record()` adds the event to an in-memory ring and a write queue, and one writer
thread appends queued lines every FLUSH_SECONDS or FLUSH_LINES (and at exit). Every event is still written. A hard
kill (SIGKILL, power loss) can lose at most the last FLUSH_SECONDS of events. The Logs and Health pages read the ring,
which is seeded once from the files, so they no longer re-parse up to 12 MiB of log on every poll.
"""
import atexit
import json
import os
from collections import deque
from pathlib import Path
import re
import threading
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parent
LOG_DIR = Path.home() / '.local' / 'state' / 'myforever'
AUDIT_FILE = LOG_DIR / 'activity.log'
MAX_BYTES = 2 * 1024 * 1024
BACKUPS = 5
_LOCK = threading.RLock()        # guards the ring and the queue (held only for list operations)
_WRITE_LOCK = threading.Lock()   # guards file writes and rotation
FLUSH_SECONDS = 1.0
FLUSH_LINES = 64
RING_SIZE = 500                  # logs() returns at most 500 events
_QUEUE = []                      # (path, line) pairs not yet on disk
_RING = {'path': None, 'seeded': False, 'entries': deque(maxlen=RING_SIZE)}
_WAKE = threading.Event()
_WRITER = {'thread': None}
_ALLOWED = {
    'client_ip', 'method', 'route', 'status', 'duration_ms', 'search',
    'result_count', 'provider', 'model', 'selected_count', 'query_chars',
    'task', 'source_count', 'error_type', 'outcome', 'action', 'http_status',
    'message_count', 'online_count', 'file_count', 'item_count', 'bytes',
    'session_ref', 'connection_state', 'disconnect_reason', 'reconnect_attempt',
    'auth_result', 'close_code',
}
_SENSITIVE = re.compile(r'(?i)(?:sk-or-v1-[a-z0-9_-]{12,}|sk-[a-z0-9_-]{20,}|eyJ[a-z0-9_-]{40,}|bearer\s+[a-z0-9._~+/=-]{12,})')
_QUERY = re.compile(r"(?P<url>\b/(?:[^\s?\"']*))\?[^\s\"']*")
_KV_SECRET = re.compile(r"(?i)\b(authorization|api[_-]?key|secret|token|password)([\"\s]*[:=][\"\s]*)[^\s,}\"']+")
_AUTH = re.compile(r"(?i)\bauthorization\s*[:=]\s*(?:basic|bearer)\s+[^\s,}\"']+")


def _private_dir():
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    try:
        os.chmod(LOG_DIR, 0o700)
    except OSError:
        pass


def _clean(value, limit=300):
    text = ''.join(ch for ch in str(value) if ch in '\t ' or ord(ch) >= 32)
    if _SENSITIVE.search(text):
        return '[redacted sensitive-looking value]'
    return text[:limit]


def _clean_detail(key, value):
    if isinstance(value, (int, float, bool)):
        return value
    return _clean(value, 120 if key == 'search' else 300)


def record(event, client_ip=None, **details):
    """Queue one allowlisted JSON event; logging failures never break requests and never block on disk."""
    payload = {
        'time': datetime.now(timezone.utc).isoformat(timespec='seconds'),
        'event': _clean(event, 80),
        'client_ip': _clean(client_ip, 80) if client_ip else '',
        'details': {key: _clean_detail(key, value)
                    for key, value in details.items() if key in _ALLOWED and value is not None},
    }
    line = json.dumps(payload, ensure_ascii=False, separators=(',', ':')) + '\n'
    path = AUDIT_FILE
    with _LOCK:
        if _RING['path'] != path:
            _RING.update(path=path, seeded=False, entries=deque(maxlen=RING_SIZE))
        _RING['entries'].append(payload)
        _QUEUE.append((path, line))
        pending = len(_QUEUE)
    _ensure_writer()
    if pending >= FLUSH_LINES:
        _WAKE.set()


def _ensure_writer():
    thread = _WRITER['thread']
    if thread is not None and thread.is_alive():
        return
    with _LOCK:
        thread = _WRITER['thread']
        if thread is None or not thread.is_alive():
            thread = threading.Thread(target=_writer_loop, name='audit-log-writer', daemon=True)
            _WRITER['thread'] = thread
            thread.start()


def _writer_loop():
    while True:
        _WAKE.wait(FLUSH_SECONDS)
        _WAKE.clear()
        flush()


def flush():
    """Write every queued event now (the writer thread, logs() and exit call this)."""
    with _WRITE_LOCK:
        _drain_locked()


def _drain_locked():
    with _LOCK:
        batch = _QUEUE[:]
        del _QUEUE[:]
    by_path = {}
    for path, line in batch:
        by_path.setdefault(path, []).append(line)
    for path, lines in by_path.items():
        try:
            _append(path, lines)
        except OSError:
            pass


def _append(path, lines):
    directory = path.parent
    directory.mkdir(parents=True, exist_ok=True)
    try:
        os.chmod(directory, 0o700)
    except OSError:
        pass
    for line in lines:
        # Rotation is checked per line, as before, so files keep their size bound.
        if path.exists() and path.stat().st_size + len(line.encode('utf-8')) > MAX_BYTES:
            oldest = directory / f'{path.name}.{BACKUPS}'
            oldest.unlink(missing_ok=True)
            for n in range(BACKUPS - 1, 0, -1):
                old, new = directory / f'{path.name}.{n}', directory / f'{path.name}.{n + 1}'
                if old.exists(): old.replace(new)
            if path.exists(): path.replace(directory / f'{path.name}.1')
        with path.open('a', encoding='utf-8') as stream:
            stream.write(line)
    try: os.chmod(path, 0o600)
    except OSError: pass


atexit.register(flush)


def recent_events(limit=RING_SIZE):
    """The newest `limit` events (at most RING_SIZE) from memory; seeded once from the files."""
    limit = max(1, min(int(limit), RING_SIZE))
    path = AUDIT_FILE
    with _LOCK:
        if _RING['path'] == path and _RING['seeded']:
            return list(_RING['entries'])[-limit:]
    with _WRITE_LOCK:
        # Everything queued goes to disk first, so the files hold every event recorded so far; record() waits on
        # _LOCK while the ring is rebuilt, so no event is lost between reading the files and seeding.
        with _LOCK:
            if not (_RING['path'] == path and _RING['seeded']):
                _drain_locked()
                _RING.update(path=path, seeded=True, entries=deque(_file_entries(RING_SIZE), maxlen=RING_SIZE))
            return list(_RING['entries'])[-limit:]


def _file_entries(limit):
    entries = []
    for n in range(BACKUPS, 0, -1):
        path = LOG_DIR / f'{AUDIT_FILE.name}.{n}'
        try:
            if path.is_file() and not path.is_symlink():
                entries.extend(_parse_lines(path))
        except OSError:
            continue
    try:
        if AUDIT_FILE.is_file() and not AUDIT_FILE.is_symlink():
            entries.extend(_parse_lines(AUDIT_FILE))
    except OSError:
        pass
    return entries[-limit:]


def _parse_lines(path):
    try:
        lines = path.read_text(encoding='utf-8', errors='replace').splitlines()[-MAX_BYTES:]
    except OSError:
        return []
    result = []
    for line in lines:
        try:
            item = json.loads(line)
            if isinstance(item, dict) and isinstance(item.get('event'), str):
                result.append(item)
        except (ValueError, TypeError):
            continue
    return result


def _component_tail(path, source, count=60):
    try:
        if not path.is_file() or path.is_symlink():
            return []
        with path.open('rb') as stream:
            stream.seek(max(0, path.stat().st_size - 256 * 1024))
            lines = stream.read().decode('utf-8', 'replace').splitlines()[-count:]
    except OSError:
        return []
    result = []
    for line in lines:
        safe = _QUERY.sub(r'\g<url>?[query omitted]', line)
        safe = _AUTH.sub('Authorization: [redacted]', safe)
        safe = _KV_SECRET.sub(r'\1\2[redacted]', safe)
        safe = _SENSITIVE.sub('[redacted sensitive-looking value]', safe)
        result.append({'source': source, 'line': safe[:1000]})
    return result


def _local_time(value):
    try:
        return datetime.fromtimestamp(float(value)).astimezone().strftime('%Y-%m-%d %H:%M:%S %z')
    except (TypeError, ValueError, OSError, OverflowError):
        return 'unknown time'


def _reliability_lines():
    """Supervisor journal (reliability.json) as log lines: outages first-class, then its recent events."""
    try:
        from reliability_state import ReliabilityState, describe_last_seen
        # Same file the supervisor writes (reliability_state.DEFAULT_STATE_PATH lives in LOG_DIR).
        journal = ReliabilityState(LOG_DIR / 'reliability.json').snapshot()
    except Exception:
        return [], []
    outages = []
    for row in (journal.get('outages') or [])[-50:]:
        if not isinstance(row, dict):
            continue
        minutes = (row.get('durationSeconds') or 0) / 60
        level = 'ERROR' if row.get('kind') == 'unclean_stop' else 'WARN'
        what = ('stopped without a clean shutdown (Android kill, freeze, power loss or crash)' if row.get('kind') == 'unclean_stop'
                else 'paused (Android sleep, Doze or a frozen Termux)')
        outages.append({'source': 'outages', 'line': (f"[{_local_time(row.get('startedAt'))} -> {_local_time(row.get('endedAt'))}] "
                                                      f"{level} {minutes:.1f} min: supervisor {what}. {describe_last_seen(row.get('lastSeen'))}")})
    events = []
    for row in (journal.get('events') or [])[-100:]:
        if isinstance(row, dict):
            events.append({'source': 'reliability', 'line': (f"[{_local_time(row.get('at'))}] {row.get('severity', 'INFO')} "
                                                             f"{row.get('service', '')} {row.get('event', '')}: {row.get('message', '')}")[:1000]})
    return outages, events


def logs(limit=300):
    """Return recent application events and tails of known service logs only."""
    limit = max(1, min(int(limit), 500))
    try:
        _private_dir()
    except OSError:
        pass  # A read-only home must not turn the log viewer into a server error.
    components = [
        # myforever_service.sh and the boot hook write here; myserver.log is only the manual start_myserver.sh run.
        ('supervisor', LOG_DIR / 'supervisor.log'),
        ('android-watchdog', LOG_DIR / 'android-watchdog.log'),
        ('cloudflared', ROOT / 'cloudflared.log'),
        ('local-ai', LOG_DIR / 'local-ai.log'),
    ]
    config = Path.home() / '.config' / 'myforever'
    components.extend((('direct-proxy', config / 'caddy.log'), ('dns-updater', config / 'godaddy-dns.log')))
    if (ROOT / 'myserver.log').is_file():
        components.append(('manual-start', ROOT / 'myserver.log'))
    outages, journal_events = _reliability_lines()
    return {
        'events': recent_events(limit),
        'components': [{'source': 'outages', 'lines': outages}, {'source': 'reliability', 'lines': journal_events}]
        + [{'source': source, 'lines': _component_tail(path, source)} for source, path in components],
        'limits': {'events': limit, 'linesPerComponent': 60, 'rotationMiB': MAX_BYTES // (1024 * 1024), 'rotatedFiles': BACKUPS},
        'privacy': 'Search terms and client IPs are recorded. Prompts, chat messages, document contents, passwords and API credentials are not logged. The server uses one shared password, so client IP is the only available session clue.',
    }
