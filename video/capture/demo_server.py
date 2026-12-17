"""Demo YouNode for the launch film: the real Python server + Vite, on a throwaway folder seeded with clean demo data.

Seeds realistic files (notes, PDFs from make_pdfs.mjs, free Pexels photos, generated wallpapers, two small projects),
clipboard history in folders, and a finished Agentic Chat conversation for the fixed demo owner below.
Nothing touches the real shared/ folder or database. Ctrl+C removes the folder.

usage: python3 video/capture/demo_server.py      → http://127.0.0.1:5175 (user admin, password below)
       DEMO_BUILD=1 python3 video/capture/demo_server.py  → the same on a production build (use it for motion recordings)
"""
import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
PASSWORD = 'demo-film-local-only'
API_PORT, UI_PORT = 18424, 5175
OWNER = 'younode-demo-owner-0000000000000000000000'  # also set as localStorage 'myforever-conversation-owner'

TEMP = tempfile.TemporaryDirectory(prefix='younode-demo-')
BASE = Path(TEMP.name).resolve()
REAL_HOME = Path.home()  # read before HOME is replaced below
VITE_ENV = {**os.environ, 'MYFOREVER_API_TARGET': f'http://127.0.0.1:{API_PORT}'}  # Vite keeps the real HOME for npm

# The server keeps logs, keys, models and hosting state under HOME: give it a throwaway one, so the film shows
# only demo data and nothing is written to the real ~/.local or ~/.config.
HOME = BASE / 'home'
PREFIX = BASE / 'usr'  # a stand-in Termux prefix, so the real terminal (dev_terminal.py) opens on this Mac
(PREFIX / 'bin').mkdir(parents=True)
# macOS kills a copied /bin/bash (code signing), so the prefix holds a launcher named bash that execs the real one.
(PREFIX / 'bin' / 'bash').write_text('#!/bin/bash\nexec /bin/bash "$@"\n', encoding='utf-8')
(PREFIX / 'bin' / 'bash').chmod(0o755)
HOME.mkdir()
(HOME / '.bash_profile').write_text(
    "export PS1='\\[\\e[1;32m\\]~/younode\\[\\e[0m\\] $ '\n"
    "export BASH_SILENCE_DEPRECATION_WARNING=1 CLICOLOR=1 LSCOLORS=ExGxFxdxCxDxDxhbadExEx\n"
    "cd ~/younode 2>/dev/null\n", encoding='utf-8')
os.environ.update(TERMUX_SERVER_PASSWORD=PASSWORD, MYFOREVER_API_TARGET=VITE_ENV['MYFOREVER_API_TARGET'], HOME=str(HOME),
                  PREFIX=str(PREFIX), SHELL=str(PREFIX / 'bin' / 'bash'), MYFOREVER_PTY_HOST='0',
                  BASH_SILENCE_DEPRECATION_WARNING='1', USER='u0_a312', LOGNAME='u0_a312')
sys.path.insert(0, str(ROOT))
import app_db  # noqa: E402
import server  # noqa: E402
import server_logs  # noqa: E402
from reliability_state import ReliabilityState  # noqa: E402

SHARED = BASE / 'shared'
DAY = 86400
NOW = time.time()
LOCAL_MODEL = 'qwen25-05b-q4km'  # Qwen2.5 0.5B Instruct, the app's default local model (local_ai.py)


def write(rel, text, age_days=0.0):
    path = SHARED / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding='utf-8')
    touch(path, age_days)


def touch(path, age_days):
    stamp = NOW - age_days * DAY
    os.utime(path, (stamp, stamp))


def seed_files():
    write('Notes/2026-12-17 standup.md', """# Standup — Dec 17

## Done
- Shipped the frosted menu and gliding tab bar
- Fixed the terminal sheet gap on phones
- Renamed the product to YouNode

## Today
- Record the launch film
- Write the release notes for v1.0
- Test the hand-over restart on the phone

## Blockers
- Waiting on the new demo data for screen captures
""", 0.1)
    write('Notes/2026-12-16 standup.md', """# Standup — Dec 16

- Ask bar now opens Agentic Chat as an unsent draft
- Device brief shows what needs attention
- Next: landing page polish for small phones
""", 1.1)
    write('Notes/Launch checklist.md', """# Launch checklist

- [x] Rename to YouNode
- [x] Open-source licence (MIT)
- [ ] Launch film
- [ ] Rename the GitHub repo to younode
- [ ] Post on Hacker News and r/selfhosted
""", 0.4)
    write('Notes/Ideas.md', """# Ideas

- Share a folder with a one-time link
- Phone battery and temperature in the device brief
- Offline voice notes, transcribed on the device
""", 3)
    write('Notes/Reading list.md', """# Reading list

- Designing Data-Intensive Applications
- The Pragmatic Programmer
- Self-hosting on old Android phones (blog draft)
""", 9)
    write('Projects/younode-site/index.html', """<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>YouNode</title><link rel="stylesheet" href="style.css"></head>
<body><main><h1>Your files, in your hands.</h1><p>Self-hosted. Open source. Runs on Android.</p></main></body>
</html>
""", 2)
    write('Projects/younode-site/style.css', 'body{font:16px/1.6 system-ui;margin:0;display:grid;place-items:center;min-height:100vh}\nh1{font-size:3rem;letter-spacing:-.02em}\n', 2)
    write('Projects/younode-site/README.md', '# younode-site\n\nThe landing page, served by YouNode Hosting.\n', 2)
    write('Projects/notes-api/main.py', """from http.server import BaseHTTPRequestHandler, HTTPServer
import json


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        body = json.dumps({"status": "ok", "notes": 42}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(body)


HTTPServer(("0.0.0.0", 3000), Handler).serve_forever()
""", 5)
    write('Projects/notes-api/requirements.txt', '# standard library only\n', 5)
    write('Projects/notes-api/Dockerfile', 'FROM python:3.12-slim\nCOPY main.py .\nEXPOSE 3000\nCMD ["python", "main.py"]\n', 5)
    pdfs = HERE / 'demo-files' / 'pdf'
    for name, age in (('Product roadmap 2027.pdf', 0.6), ('Invoice 1042.pdf', 4), ('Lease agreement.pdf', 30), ('Tax summary 2026.pdf', 12)):
        if (pdfs / name).exists():
            dest = SHARED / 'Documents' / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(pdfs / name, dest)
            touch(dest, age)
    photos = HERE / 'demo-files' / 'photos'  # free Unsplash photos via picsum.photos (Unsplash licence)
    for i, src in enumerate(sorted(photos.glob('*.jpg'))):
        dest = SHARED / 'Photos' / 'Favourites' / src.name
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(src, dest)
        touch(dest, 3 + i * 0.4)
    backup = SHARED / 'Backups' / 'notes-2026-12-01.zip'
    backup.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(backup, 'w', zipfile.ZIP_DEFLATED) as z:
        for p in (SHARED / 'Notes').glob('*.md'):
            z.write(p, p.name)
    touch(backup, 16)
    for folder in ('Notes', 'Documents', 'Photos', 'Projects', 'Backups', 'Photos/Favourites'):
        if (SHARED / folder).exists():
            touch(SHARED / folder, 0.1 if folder == 'Notes' else 2)


def seed_clipboard():
    items = [
        ('ssh -p 8022 u0_a312@younode.local', 'Commands'),
        ('bash myforever_service.sh status', 'Commands'),
        ('git pull --ff-only && bash scripts/build_client.sh', 'Commands'),
        ('https://files.costop.in/home', 'Links'),
        ('https://github.com/rajputshashank003/younode', 'Links'),
        ('Release notes v1.0: agentic home, frosted menu, gliding tab bar, iOS-style sheet pull, YouNode rename.', None),
        ('{"name": "notes-api", "port": 3000, "public": true}', None),
        ('Pick up the hand-over restart after the launch film.', None),
    ]
    folders = {}
    for name in ('Commands', 'Links'):
        folders[name] = app_db.clipboard_folder_create(name)['id']
    for text, folder in items:
        saved = app_db.clipboard_save(text)
        item_id = saved.get('id') if isinstance(saved, dict) else None
        if item_id and folder:
            app_db.clipboard_update(item_id, {'folderId': folders[folder]})
        time.sleep(0.01)


def seed_chat():
    convo = app_db.create_conversation(OWNER, 'New chat', LOCAL_MODEL)
    app_db.add_message(OWNER, convo['id'], 'user', 'Summarize my notes from today')
    answer = """Here's today at a glance:

**Shipped**
- Frosted menu and the gliding tab bar
- Terminal sheet no longer shows a gap on phones
- The product is now **YouNode**

**Today**
1. Record the launch film
2. Write the v1.0 release notes
3. Test the hand-over restart on the phone

**Still open:** rename the GitHub repo to `younode`, then post on Hacker News and r/selfhosted."""
    sources = [{'path': 'Notes/2026-12-17 standup.md', 'name': '2026-12-17 standup.md'},
               {'path': 'Notes/Launch checklist.md', 'name': 'Launch checklist.md'}]
    app_db.add_message(OWNER, convo['id'], 'assistant', answer, LOCAL_MODEL, {'sources': sources})
    for title in ('Write a shell command that finds big files', 'Plan my day', 'Explain this Python error'):
        c = app_db.create_conversation(OWNER, title, LOCAL_MODEL)
        app_db.add_message(OWNER, c['id'], 'user', title)
        app_db.add_message(OWNER, c['id'], 'assistant', 'Done — see above.', LOCAL_MODEL)


def seed_terminal_home():
    """~/younode in the shell: a small, clean checkout-like folder for the terminal shots."""
    repo = HOME / 'younode'
    for rel in ('server.py', 'app_db.py', 'agent.py', 'dev_terminal.py', 'hosting.py', 'run_myforever.sh', 'README.md', 'LICENSE'):
        src = ROOT / rel
        (repo / rel).parent.mkdir(parents=True, exist_ok=True)
        if src.exists():
            shutil.copy(src, repo / rel)
    for folder in ('client', 'skills', 'tests', 'termux', 'scripts'):
        (repo / folder).mkdir(exist_ok=True)


def seed_reliability():
    """A realistic supervisor journal: one crash at night, restarted in seconds, healthy since."""
    state = ReliabilityState(server_logs.LOG_DIR / 'reliability.json')
    crash = NOW - 0.6 * DAY
    state.record_event('INFO', 'boot', 'boot_start', 'Termux:Boot started the supervisor', timestamp=NOW - 3.2 * DAY)
    state.record_event('INFO', 'backend', 'started', 'Backend listening on :8000', timestamp=NOW - 3.2 * DAY + 2)
    state.record_event('INFO', 'tunnel', 'connected', 'Cloudflare tunnel connected (4 edge connections)', timestamp=NOW - 3.2 * DAY + 6)
    state.record_event('ERROR', 'backend', 'unexpected_exit', 'Backend exited with code 137 (killed by Android low memory)', timestamp=crash)
    state.record_event('WARN', 'supervisor', 'restart', 'Restarting the backend (attempt 1 of 5)', timestamp=crash + 1.2)
    state.record_event('INFO', 'backend', 'recovered', 'Backend healthy again after 2.8 s', timestamp=crash + 4.0)
    state.record_outage('unclean_stop', crash, crash + 4.0)
    state.increment_restart('backend')


server.ROOT = SHARED
SHARED.mkdir()
app_db.DB_PATH = BASE / 'private' / 'demo.sqlite3'
app_db.init()
seed_files()
seed_clipboard()
seed_chat()
seed_terminal_home()
seed_reliability()
(BASE / 'owner.json').write_text(json.dumps({'owner': OWNER}))

api = server.MyForeverHTTPServer(('127.0.0.1', API_PORT), server.FileHandler)  # the deeper accept queue production uses
api.password = PASSWORD
threading.Thread(target=api.serve_forever, daemon=True).start()
if os.environ.get('DEMO_BUILD'):
    # Recording mode: a production build (bundled, production React) is far smoother than the dev server, whose lazy
    # module loading and dev-mode React stall the page mid-animation. Built outside client/dist, served by vite preview
    # with the same /api proxy.
    out = ROOT / 'video' / 'out' / 'client-dist'
    subprocess.run(['npx', 'vite', 'build', '--outDir', str(out), '--emptyOutDir'], cwd=ROOT / 'client', env=VITE_ENV, check=True)
    vite = subprocess.Popen(['npx', 'vite', 'preview', '--outDir', str(out), '--host', '127.0.0.1', '--port', str(UI_PORT), '--strictPort'], cwd=ROOT / 'client', env=VITE_ENV)
else:
    vite = subprocess.Popen(['npm', 'run', 'dev', '--', '--host', '127.0.0.1', '--port', str(UI_PORT), '--strictPort'], cwd=ROOT / 'client', env=VITE_ENV)
print(f'demo ready: http://127.0.0.1:{UI_PORT}  base={BASE}', flush=True)


def stop(*_args):
    vite.terminate()
    api.shutdown()
    api.server_close()
    try:
        vite.wait(timeout=10)
    finally:
        TEMP.cleanup()
    raise SystemExit(0)


signal.signal(signal.SIGTERM, stop)
signal.signal(signal.SIGINT, stop)
try:
    while vite.poll() is None:
        time.sleep(0.2)
finally:
    stop()
