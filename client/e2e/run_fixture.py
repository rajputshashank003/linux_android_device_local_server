"""Run Vite and the real Python server against isolated fixture data for Playwright."""
import os
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
from http.server import ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TEMP = tempfile.TemporaryDirectory(prefix='myforever-e2e-')
os.environ['TERMUX_SERVER_PASSWORD'] = 'e2e-local-only-password'
os.environ['MYFOREVER_API_TARGET'] = 'http://127.0.0.1:18423'
sys.path.insert(0, str(ROOT))
import app_db
import server

# Resolve symlinks (macOS /var -> /private/var) like production, where ROOT is resolved.
server.ROOT = Path(TEMP.name).resolve() / 'shared'
server.ROOT.mkdir()
(server.ROOT / 'fixture.txt').write_text('fixture data', encoding='utf-8')
app_db.DB_PATH = Path(TEMP.name) / 'private' / 'test.sqlite3'
app_db.init()
api = ThreadingHTTPServer(('127.0.0.1', 18423), server.FileHandler)
api.password = 'e2e-local-only-password'
thread = threading.Thread(target=api.serve_forever, daemon=True)
thread.start()
process = subprocess.Popen(['npm', 'run', 'dev', '--', '--host', '127.0.0.1', '--port', '5173'], cwd=ROOT / 'client', env=os.environ.copy())
def stop(*_args):
    process.terminate()
    api.shutdown()
    api.server_close()
    process.wait(timeout=10)
    TEMP.cleanup()
    raise SystemExit(0)
signal.signal(signal.SIGTERM, stop)
signal.signal(signal.SIGINT, stop)
try:
    while process.poll() is None:
        time.sleep(.2)
finally:
    stop()
