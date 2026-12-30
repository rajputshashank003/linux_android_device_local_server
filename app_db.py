"""Private SQLite metadata, conversations, and local document chunks for MyForever."""
import json
import os
import re
import secrets
import sqlite3
import threading
import time
import uuid
from pathlib import Path

DB_PATH = Path(os.environ.get('MYFOREVER_DB_PATH', str(Path.home() / '.local' / 'share' / 'myforever' / 'platform.sqlite3'))).expanduser()
SCHEMA_VERSION = 6
MAX_CLIPBOARD_BYTES = 10 * 1024 * 1024
# Unsorted entries kept (not pinned, not in a folder, no custom title). Organized entries are never trimmed.
MAX_CLIPBOARD_HISTORY = 100
MAX_CLIPBOARD_LIST = 1000
CLIPBOARD_PREVIEW_CHARS = 280
MAX_CLIPBOARD_TITLE = 120
MAX_CLIPBOARD_FOLDER_NAME = 60
MAX_CLIPBOARD_FOLDERS = 100
MAX_CLIPBOARD_BULK = 500
MAX_CLIPBOARD_QUERY = 200
CLIPBOARD_SORTS = ('newest', 'oldest')
CLIPBOARD_VIEWS = ('all', 'pinned', 'unfiled', 'folder')
OWNER_RE = re.compile(r'^[A-Za-z0-9_-]{32,64}$')
MAX_TITLE = 100
MAX_MESSAGE = 30000
MAX_MESSAGES = 1000


class _ClosingConnection(sqlite3.Connection):
    def __exit__(self, exc_type, exc_value, traceback):
        try:
            return super().__exit__(exc_type, exc_value, traceback)
        finally:
            self.close()


# Database paths whose location check, directory mode, WAL mode and file mode are already set. WAL is stored in the
# database file, so it only needs setting once; the per-connection PRAGMAs below are cheap. The server opens one
# connection per request (one thread per request), so this, not a connection pool, is what saves the work.
_PREPARED = set()
_PREPARED_LOCK = threading.Lock()


def _connect():
    key = str(DB_PATH)
    prepared = key in _PREPARED and DB_PATH.exists()
    if not prepared:
        try:
            from agent import ROOT as shared_root
            if DB_PATH.expanduser().resolve().is_relative_to(shared_root.resolve()):
                raise RuntimeError('The application database must be stored outside the public Shared directory.')
        except ImportError:
            pass
        DB_PATH.parent.mkdir(parents=True, exist_ok=True)
        try: os.chmod(DB_PATH.parent, 0o700)
        except OSError: pass
    db = sqlite3.connect(DB_PATH, timeout=5, isolation_level='DEFERRED', factory=_ClosingConnection)
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA foreign_keys=ON')
    db.execute('PRAGMA busy_timeout=5000')
    if not prepared:
        db.execute('PRAGMA journal_mode=WAL')
        try: os.chmod(DB_PATH, 0o600)
        except OSError: pass
        with _PREPARED_LOCK:
            _PREPARED.add(key)
    return db


def ready():
    """Cheap readiness check for the supervisor: the database opens and answers (no table scans)."""
    try:
        with _connect() as db:
            db.execute('SELECT 1').fetchone()
        return {'state': 'healthy'}
    except (OSError, sqlite3.Error, RuntimeError) as exc:
        return {'state': 'unavailable', 'error': type(exc).__name__}


def init():
    with _connect() as db:
        version = db.execute('PRAGMA user_version').fetchone()[0]
        if version > SCHEMA_VERSION:
            raise RuntimeError('YouNode database is newer than this server version.')
        if version < 1:
            db.executescript('''
                CREATE TABLE conversations (
                    id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, title TEXT NOT NULL,
                    model TEXT NOT NULL DEFAULT '', created_at REAL NOT NULL, updated_at REAL NOT NULL
                );
                CREATE INDEX conversations_owner_updated ON conversations(owner_id, updated_at DESC);
                CREATE TABLE messages (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
                    role TEXT NOT NULL CHECK(role IN ('user','assistant','tool')),
                    content TEXT NOT NULL, model TEXT NOT NULL DEFAULT '',
                    created_at REAL NOT NULL, metadata TEXT NOT NULL DEFAULT '{}'
                );
                CREATE INDEX messages_conversation_id ON messages(conversation_id,id);
                CREATE TABLE documents (
                    id TEXT PRIMARY KEY, path TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
                    sha256 TEXT NOT NULL, size INTEGER NOT NULL, modified REAL NOT NULL,
                    status TEXT NOT NULL, error TEXT NOT NULL DEFAULT '',
                    indexed_at REAL NOT NULL, chunk_count INTEGER NOT NULL DEFAULT 0
                );
                CREATE TABLE document_chunks (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
                    chunk_index INTEGER NOT NULL, page INTEGER, content TEXT NOT NULL,
                    UNIQUE(document_id, chunk_index)
                );
                CREATE INDEX chunks_document_id ON document_chunks(document_id,chunk_index);
                CREATE TABLE settings (
                    key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at REAL NOT NULL
                );
                PRAGMA user_version=1;
            ''')
        version=db.execute('PRAGMA user_version').fetchone()[0]
        if version < 2:
            db.executescript('''
                CREATE TABLE IF NOT EXISTS indexing_jobs (
                    id TEXT PRIMARY KEY, status TEXT NOT NULL, total INTEGER NOT NULL,
                    done INTEGER NOT NULL, current TEXT NOT NULL DEFAULT '',
                    results TEXT NOT NULL DEFAULT '[]', error TEXT NOT NULL DEFAULT '',
                    started_at REAL NOT NULL, updated_at REAL NOT NULL
                );
                CREATE INDEX IF NOT EXISTS indexing_jobs_updated ON indexing_jobs(updated_at DESC);
                PRAGMA user_version=2;
            ''')
        version=db.execute('PRAGMA user_version').fetchone()[0]
        if version < 3:
            db.executescript('''
                CREATE TABLE IF NOT EXISTS hosted_apps (
                    id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, name TEXT NOT NULL,
                    image_reference TEXT NOT NULL, runtime_alias TEXT NOT NULL UNIQUE,
                    container_port INTEGER NOT NULL, host_port INTEGER NOT NULL,
                    health_path TEXT NOT NULL DEFAULT '/', public INTEGER NOT NULL DEFAULT 0,
                    command_json TEXT NOT NULL DEFAULT '[]', environment_keys_json TEXT NOT NULL DEFAULT '[]',
                    status TEXT NOT NULL, process_pid INTEGER, process_start_ticks INTEGER,
                    error TEXT NOT NULL DEFAULT '', log_file TEXT NOT NULL,
                    created_at REAL NOT NULL, updated_at REAL NOT NULL
                );
                CREATE INDEX IF NOT EXISTS hosted_apps_owner_updated ON hosted_apps(owner_id,updated_at DESC);
                PRAGMA user_version=3;
            ''')
        version=db.execute('PRAGMA user_version').fetchone()[0]
        if version < 4:
            db.executescript('''
                CREATE TABLE IF NOT EXISTS clipboard_items (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL,
                    size INTEGER NOT NULL, created_at REAL NOT NULL
                );
                CREATE INDEX IF NOT EXISTS clipboard_items_created ON clipboard_items(created_at DESC, id DESC);
                PRAGMA user_version=4;
            ''')
        _migrate_clipboard_v5(db)
        _migrate_cron_v6(db)
    return {'ok': True, 'schemaVersion': SCHEMA_VERSION}


def connection():
    """A new connection to the application database (for feature modules such as cron_jobs.py)."""
    return _connect()


def _migrate_clipboard_v5(db):
    """Smart clipboard: folders, custom titles and pins. Additive and atomic; existing entries are kept unchanged."""
    if db.in_transaction: db.commit()
    db.execute('BEGIN IMMEDIATE')
    try:
        # Re-check inside the write lock: another process may have migrated first.
        if db.execute('PRAGMA user_version').fetchone()[0] >= 5:
            db.rollback(); return
        db.execute('''CREATE TABLE IF NOT EXISTS clipboard_folders (
            id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
            created_at REAL NOT NULL, updated_at REAL NOT NULL)''')
        db.execute('CREATE UNIQUE INDEX IF NOT EXISTS clipboard_folders_name ON clipboard_folders(name COLLATE NOCASE)')
        columns = {row['name'] for row in db.execute('PRAGMA table_info(clipboard_items)')}
        if 'title' not in columns: db.execute("ALTER TABLE clipboard_items ADD COLUMN title TEXT NOT NULL DEFAULT ''")
        if 'pinned_at' not in columns: db.execute('ALTER TABLE clipboard_items ADD COLUMN pinned_at REAL')
        if 'folder_id' not in columns:
            db.execute('ALTER TABLE clipboard_items ADD COLUMN folder_id INTEGER REFERENCES clipboard_folders(id) ON DELETE SET NULL')
        if 'updated_at' not in columns: db.execute('ALTER TABLE clipboard_items ADD COLUMN updated_at REAL')
        # Set the first time an entry is pinned, titled or filed; such entries are never trimmed automatically.
        if 'organized_at' not in columns: db.execute('ALTER TABLE clipboard_items ADD COLUMN organized_at REAL')
        db.execute('UPDATE clipboard_items SET updated_at=created_at WHERE updated_at IS NULL')
        db.execute('CREATE INDEX IF NOT EXISTS clipboard_items_folder ON clipboard_items(folder_id)')
        db.execute('CREATE INDEX IF NOT EXISTS clipboard_items_pinned ON clipboard_items(pinned_at)')
        db.execute('PRAGMA user_version=5')
        db.commit()
    except BaseException:
        db.rollback(); raise


def _migrate_cron_v6(db):
    """Cron Jobs: scheduled jobs and their run history. Additive and atomic. Jobs are never hard-deleted (a deleted job
    keeps `deleted_at`) and runs are never deleted, so the history stays complete. Runs with status 'queued' are the
    run queue (started_at stays NULL until a worker starts them)."""
    if db.in_transaction: db.commit()
    db.execute('BEGIN IMMEDIATE')
    try:
        if db.execute('PRAGMA user_version').fetchone()[0] >= 6:
            db.rollback(); return
        db.execute('''CREATE TABLE IF NOT EXISTS cron_jobs (
            id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
            kind TEXT NOT NULL CHECK(kind IN ('http','health','script')),
            schedule TEXT NOT NULL, timezone TEXT NOT NULL DEFAULT 'UTC', config TEXT NOT NULL DEFAULT '{}',
            enabled INTEGER NOT NULL DEFAULT 1, catch_up TEXT NOT NULL DEFAULT 'once',
            retries INTEGER NOT NULL DEFAULT 0, retry_delay INTEGER NOT NULL DEFAULT 30,
            alert INTEGER NOT NULL DEFAULT 1, alert_after INTEGER NOT NULL DEFAULT 1,
            pause_after INTEGER NOT NULL DEFAULT 0, paused_reason TEXT NOT NULL DEFAULT '',
            next_run_at REAL, last_run_at REAL, last_status TEXT NOT NULL DEFAULT '',
            consecutive_failures INTEGER NOT NULL DEFAULT 0, alerted INTEGER NOT NULL DEFAULT 0,
            health_state TEXT NOT NULL DEFAULT '', state_changed_at REAL, last_result TEXT NOT NULL DEFAULT '',
            created_at REAL NOT NULL, updated_at REAL NOT NULL, deleted_at REAL)''')
        db.execute('CREATE INDEX IF NOT EXISTS cron_jobs_due ON cron_jobs(deleted_at, enabled, next_run_at)')
        db.execute('''CREATE TABLE IF NOT EXISTS cron_runs (
            id INTEGER PRIMARY KEY AUTOINCREMENT, job_id INTEGER NOT NULL REFERENCES cron_jobs(id),
            trigger TEXT NOT NULL, scheduled_for REAL, queued_at REAL, started_at REAL, finished_at REAL,
            status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 1, duration_ms INTEGER, http_status INTEGER,
            summary TEXT NOT NULL DEFAULT '', output TEXT NOT NULL DEFAULT '', error TEXT NOT NULL DEFAULT '')''')
        db.execute('CREATE INDEX IF NOT EXISTS cron_runs_job ON cron_runs(job_id, id DESC)')
        db.execute('CREATE INDEX IF NOT EXISTS cron_runs_status ON cron_runs(status)')
        db.execute('PRAGMA user_version=6')
        db.commit()
    except BaseException:
        db.rollback(); raise


def validate_owner(value):
    if not isinstance(value, str) or not OWNER_RE.fullmatch(value):
        raise ValueError('Invalid conversation owner.')
    return value


def new_owner_id():
    return secrets.token_urlsafe(32)


def _conversation(row):
    return {k: row[k] for k in ('id','title','model','created_at','updated_at')}


def create_conversation(owner, title='New chat', model=''):
    owner = validate_owner(owner)
    title = ' '.join(str(title).split())[:MAX_TITLE] or 'New chat'
    model = str(model)[:160]
    now = time.time(); cid = str(uuid.uuid4())
    with _connect() as db:
        count = db.execute('SELECT COUNT(*) FROM conversations WHERE owner_id=?',(owner,)).fetchone()[0]
        if count >= 200:
            raise ValueError('This browser has reached the 200-conversation limit. Delete an old conversation first.')
        db.execute('INSERT INTO conversations(id,owner_id,title,model,created_at,updated_at) VALUES(?,?,?,?,?,?)',
                   (cid,owner,title,model,now,now))
        row = db.execute('SELECT * FROM conversations WHERE id=?',(cid,)).fetchone()
    return _conversation(row)


def list_conversations(owner, limit=100):
    owner = validate_owner(owner); limit = max(1,min(int(limit),200))
    with _connect() as db:
        rows = db.execute('SELECT * FROM conversations WHERE owner_id=? ORDER BY updated_at DESC LIMIT ?',
                          (owner,limit)).fetchall()
        return [_conversation(row) for row in rows]


def get_conversation(owner, cid, limit=MAX_MESSAGES):
    owner = validate_owner(owner); limit=max(1,min(int(limit),MAX_MESSAGES))
    with _connect() as db:
        row=db.execute('SELECT * FROM conversations WHERE id=? AND owner_id=?',(str(cid),owner)).fetchone()
        if row is None: return None
        messages=db.execute('SELECT id,role,content,model,created_at,metadata FROM messages WHERE conversation_id=? ORDER BY id DESC LIMIT ?',
                            (str(cid),limit)).fetchall()
    result=_conversation(row)
    result['messages']=[{'id':m['id'],'role':m['role'],'content':m['content'],'model':m['model'],
                         'created_at':m['created_at'],'metadata':json.loads(m['metadata'] or '{}')}
                        for m in reversed(messages)]
    return result


def add_message(owner, cid, role, content, model='', metadata=None):
    owner=validate_owner(owner)
    if role not in ('user','assistant','tool'): raise ValueError('Invalid message role.')
    if not isinstance(content,str) or not content.strip() or len(content)>MAX_MESSAGE:
        raise ValueError('Message must contain 1 to 30,000 characters.')
    meta=json.dumps(metadata if isinstance(metadata,dict) else {},ensure_ascii=False)
    if len(meta)>4000: raise ValueError('Message metadata is too large.')
    now=time.time()
    with _connect() as db:
        row=db.execute('SELECT title FROM conversations WHERE id=? AND owner_id=?',(str(cid),owner)).fetchone()
        if row is None: return None
        db.execute('INSERT INTO messages(conversation_id,role,content,model,created_at,metadata) VALUES(?,?,?,?,?,?)',
                   (str(cid),role,content,str(model)[:160],now,meta))
        if role=='user' and row['title']=='New chat':
            title=' '.join(content.split())[:MAX_TITLE]
            db.execute('UPDATE conversations SET title=?,updated_at=? WHERE id=?',(title or 'New chat',now,str(cid)))
        else:
            db.execute('UPDATE conversations SET updated_at=?,model=CASE WHEN ?<>\'\' THEN ? ELSE model END WHERE id=?',
                       (now,str(model)[:160],str(model)[:160],str(cid)))
        message_id=db.execute('SELECT last_insert_rowid()').fetchone()[0]
        db.execute('''DELETE FROM messages WHERE conversation_id=? AND id NOT IN
          (SELECT id FROM messages WHERE conversation_id=? ORDER BY id DESC LIMIT ?)''',(str(cid),str(cid),MAX_MESSAGES))
    return {'id':message_id,'role':role,'content':content,'model':str(model)[:160],'created_at':now,'metadata':metadata or {}}


def rename_conversation(owner,cid,title):
    owner=validate_owner(owner); title=' '.join(str(title).split())[:MAX_TITLE]
    if not title: raise ValueError('Conversation title cannot be empty.')
    with _connect() as db:
        cur=db.execute('UPDATE conversations SET title=?,updated_at=? WHERE id=? AND owner_id=?',
                       (title,time.time(),str(cid),owner))
        return cur.rowcount>0


def delete_conversation(owner,cid):
    owner=validate_owner(owner)
    with _connect() as db:
        cur=db.execute('DELETE FROM conversations WHERE id=? AND owner_id=?',(str(cid),owner))
        return cur.rowcount>0


def upsert_document(path,name,sha256,size,modified,chunks,error=''):
    now=time.time(); status='ready' if chunks else 'error'
    with _connect() as db:
        old=db.execute('SELECT id,sha256,status,chunk_count FROM documents WHERE path=?',(path,)).fetchone()
        if old and old['sha256']==sha256 and old['status']=='ready':
            return {'unchanged':True,'id':old['id'],'chunks':old['chunk_count']}
        doc_id=old['id'] if old else secrets.token_hex(16)
        if old and error and not chunks:
            # Keep the last valid chunk set transactionally when re-extraction
            # fails. Mark it unusable for retrieval until a successful reindex.
            db.execute('''UPDATE documents SET name=?,sha256=?,size=?,modified=?,status='error',error=?,indexed_at=? WHERE id=?''',
              (name,sha256,int(size),float(modified),str(error)[:300],now,doc_id))
            return {'unchanged':False,'id':doc_id,'chunks':old['chunk_count'],'status':'error','error':str(error)[:300]}
        if old:
            db.execute('DELETE FROM document_chunks WHERE document_id=?',(doc_id,))
            db.execute('''UPDATE documents SET name=?,sha256=?,size=?,modified=?,status=?,error=?,indexed_at=?,chunk_count=? WHERE id=?''',
              (name,sha256,int(size),float(modified),status,str(error)[:300],now,len(chunks),doc_id))
        else:
            db.execute('''INSERT INTO documents(id,path,name,sha256,size,modified,status,error,indexed_at,chunk_count)
              VALUES(?,?,?,?,?,?,?,?,?,?)''',
              (doc_id,path,name,sha256,int(size),float(modified),status,str(error)[:300],now,len(chunks)))
        db.executemany('INSERT INTO document_chunks(document_id,chunk_index,page,content) VALUES(?,?,?,?)',
                       [(doc_id,i,page,text) for i,(page,text) in enumerate(chunks)])
    return {'unchanged':False,'id':doc_id,'chunks':len(chunks),'status':status,'error':str(error)[:300]}


def indexed_documents():
    with _connect() as db:
        return [dict(row) for row in db.execute('SELECT id,path,name,sha256,size,modified,status,error,indexed_at,chunk_count FROM documents ORDER BY indexed_at DESC')]


def remove_document(path):
    with _connect() as db:
        cur=db.execute('DELETE FROM documents WHERE path=?',(path,)); return cur.rowcount>0


def retrieve_chunks(query,limit=4,max_chars=6000):
    terms=list(dict.fromkeys(t.casefold() for t in re.findall(r'[\w-]{2,}',str(query))))[:16]
    if not terms:return []
    with _connect() as db:
        rows=db.execute('''SELECT d.path,d.name,c.page,c.content FROM document_chunks c
          JOIN documents d ON d.id=c.document_id WHERE d.status='ready' ORDER BY d.indexed_at DESC LIMIT 4000''').fetchall()
    ranked=[]
    for row in rows:
        text=row['content']; low=text.casefold()
        score=sum(low.count(t) for t in terms)
        if score: ranked.append((score,row))
    ranked.sort(key=lambda x:(-x[0],x[1]['path']))
    result=[]; used=0
    for _,row in ranked:
        value=row['content'][:max(0,max_chars-used)]
        if not value:break
        result.append({'path':row['path'],'name':row['name'],'page':row['page'],'text':value})
        used+=len(value)
        if len(result)>=max(1,min(limit,8)) or used>=max_chars:break
    return result



def save_index_job(job):
    job_id=str(job.get('id',''))
    if not re.fullmatch(r'[a-f0-9]{32}',job_id): raise ValueError('Invalid indexing job identifier.')
    status=job.get('status','running')
    if status not in ('running','complete','failed'): raise ValueError('Invalid indexing job state.')
    now=time.time()
    results=json.dumps(job.get('results',[])[:MAX_MESSAGES],ensure_ascii=False)
    query="""INSERT INTO indexing_jobs(id,status,total,done,current,results,error,started_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status,total=excluded.total,
      done=excluded.done,current=excluded.current,results=excluded.results,error=excluded.error,updated_at=excluded.updated_at"""
    with _connect() as db:
        db.execute(query,(job_id,status,max(0,int(job.get('total',0))),max(0,int(job.get('done',0))),
          str(job.get('current',''))[:500],results,str(job.get('error',''))[:300],float(job.get('startedAt') or now),now))


def last_index_job():
    with _connect() as db:
        row=db.execute('SELECT * FROM indexing_jobs ORDER BY updated_at DESC LIMIT 1').fetchone()
    if not row:return None
    return {'id':row['id'],'running':row['status']=='running','status':row['status'],'total':row['total'],
            'done':row['done'],'current':row['current'],'results':json.loads(row['results'] or '[]'),
            'error':row['error'],'startedAt':row['started_at'],'updatedAt':row['updated_at']}

HEALTH_COUNTS_TTL = 10.0
_HEALTH_CACHE = {'key': None, 'at': 0.0, 'value': None}


def health():
    """Database state and row counts. Counts are cached for HEALTH_COUNTS_TTL seconds (the Health page polls)."""
    key = str(DB_PATH)
    now = time.monotonic()
    cached = _HEALTH_CACHE
    if cached['key'] == key and cached['value'] is not None and now - cached['at'] < HEALTH_COUNTS_TTL:
        return dict(cached['value'])
    value = _health_uncached()
    if value.get('state') == 'healthy':
        cached.update(key=key, at=now, value=dict(value))
    return value


def _health_uncached():
    try:
        with _connect() as db:
            db.execute('SELECT 1').fetchone()
            conversations=db.execute('SELECT COUNT(*) FROM conversations').fetchone()[0]
            messages=db.execute('SELECT COUNT(*) FROM messages').fetchone()[0]
            docs=db.execute('SELECT COUNT(*) FROM documents WHERE status=\'ready\'').fetchone()[0]
            chunks=db.execute('SELECT COUNT(*) FROM document_chunks').fetchone()[0]
            jobs=db.execute('SELECT COUNT(*) FROM indexing_jobs').fetchone()[0]
            hosted_apps=db.execute('SELECT COUNT(*) FROM hosted_apps').fetchone()[0]
            clipboard_items=db.execute('SELECT COUNT(*) FROM clipboard_items').fetchone()[0]
        return {'state':'healthy','path':'private application storage','sizeBytes':DB_PATH.stat().st_size if DB_PATH.exists() else 0,
                'conversations':conversations,'messages':messages,'indexedDocuments':docs,'indexedChunks':chunks,'indexingJobs':jobs,'hostedApps':hosted_apps,'clipboardItems':clipboard_items}
    except (OSError,sqlite3.Error,RuntimeError) as exc:
        return {'state':'unavailable','error':type(exc).__name__}


def _hosted_app(row):
    if row is None: return None
    result={k:row[k] for k in ('id','owner_id','name','image_reference','runtime_alias','container_port','host_port','health_path','status','process_pid','process_start_ticks','error','log_file','created_at','updated_at')}
    result['public']=bool(row['public'])
    result['command']=json.loads(row['command_json'] or '[]')
    result['environmentKeys']=json.loads(row['environment_keys_json'] or '[]')
    return result


def create_hosted_app(app):
    required=('id','owner_id','name','image_reference','runtime_alias','container_port','host_port','health_path','log_file')
    for key in required:
        if key not in app: raise ValueError('Missing application metadata.')
    now=time.time()
    with _connect() as db:
        db.execute('''INSERT INTO hosted_apps(id,owner_id,name,image_reference,runtime_alias,container_port,host_port,health_path,public,command_json,environment_keys_json,status,log_file,created_at,updated_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',(app['id'],app['owner_id'],app['name'],app['image_reference'],app['runtime_alias'],int(app['container_port']),int(app['host_port']),app['health_path'],int(bool(app.get('public',False))),json.dumps(app.get('command',[])),json.dumps(app.get('environmentKeys',[])),app.get('status','preparing'),app['log_file'],now,now))
        return _hosted_app(db.execute('SELECT * FROM hosted_apps WHERE id=?',(app['id'],)).fetchone())


def get_hosted_app(app_id, owner_id=None):
    with _connect() as db:
        if owner_id is None: row=db.execute('SELECT * FROM hosted_apps WHERE id=?',(str(app_id),)).fetchone()
        else: row=db.execute('SELECT * FROM hosted_apps WHERE id=? AND owner_id=?',(str(app_id),str(owner_id))).fetchone()
        return _hosted_app(row)


def list_hosted_apps(owner_id):
    with _connect() as db:
        rows=db.execute('SELECT * FROM hosted_apps WHERE owner_id=? ORDER BY updated_at DESC',(str(owner_id),)).fetchall()
        return [_hosted_app(row) for row in rows]


def update_hosted_app(app_id, owner_id=None, **fields):
    allowed={'status','process_pid','process_start_ticks','error','public','name','container_port','host_port','health_path'}
    updates={key:value for key,value in fields.items() if key in allowed}
    if not updates: return get_hosted_app(app_id,owner_id)
    updates['updated_at']=time.time()
    assignments=','.join(f'{key}=?' for key in updates)
    params=[int(v) if k=='public' else v for k,v in updates.items()]
    with _connect() as db:
        if owner_id is None: cur=db.execute(f'UPDATE hosted_apps SET {assignments} WHERE id=?',(*params,str(app_id)))
        else: cur=db.execute(f'UPDATE hosted_apps SET {assignments} WHERE id=? AND owner_id=?',(*params,str(app_id),str(owner_id)))
        if not cur.rowcount:return None
    return get_hosted_app(app_id,owner_id)


def delete_hosted_app(app_id, owner_id=None):
    with _connect() as db:
        if owner_id is None: cur=db.execute('DELETE FROM hosted_apps WHERE id=?',(str(app_id),))
        else: cur=db.execute('DELETE FROM hosted_apps WHERE id=? AND owner_id=?',(str(app_id),str(owner_id)))
        return cur.rowcount>0


def _iso(ts):
    return time.strftime('%Y-%m-%dT%H:%M:%S%z', time.localtime(ts)) if ts else None


class ClipboardNotFound(LookupError):
    """A clipboard entry or folder that does not exist (deleted by another device, for example)."""


class ClipboardConflict(ValueError):
    """A request that would break a uniqueness or capacity rule, such as a duplicate folder name."""


_CLIP_COLUMNS = 'i.id,i.title,i.size,i.created_at,i.updated_at,i.pinned_at,i.folder_id,f.name AS folder_name,length(i.text) AS chars'
_URL_RE = re.compile(r'^https?://([^/\s?#]+)([^\s?#]*)', re.I)
_SPACE_RE = re.compile(r'\s+')


def _casefold(value):
    return value.casefold() if isinstance(value, str) else value


def _clip_connect():
    db = _connect()
    db.create_function('casefold', 1, _casefold, deterministic=True)
    return db


def clipboard_auto_title(text):
    """Readable default title: a URL's host and path, otherwise the first non-empty line. Never changes the text."""
    head = (text or '')[:CLIPBOARD_PREVIEW_CHARS * 4]
    line = next((part.strip() for part in head.splitlines() if part.strip()), '')
    if not line: return 'Empty text' if not text else 'Whitespace'
    url = _URL_RE.match(line)
    if url and ' ' not in line:
        host = url.group(1).lower().removeprefix('www.')
        path = url.group(2).rstrip('/')
        line = host + (path if len(path) <= 40 else path[:39] + '…')
    line = _SPACE_RE.sub(' ', line)
    return line if len(line) <= 60 else line[:59].rstrip() + '…'


def _clean_title(value):
    if value is None: return ''
    if not isinstance(value, str): raise ValueError('Title must be text.')
    value = _SPACE_RE.sub(' ', value).strip()
    if len(value) > MAX_CLIPBOARD_TITLE: raise ValueError(f'Titles are limited to {MAX_CLIPBOARD_TITLE} characters.')
    return value


def _clean_folder_name(value):
    if not isinstance(value, str): raise ValueError('Folder name must be text.')
    value = _SPACE_RE.sub(' ', value).strip()
    if not value: raise ValueError('Folder name cannot be empty.')
    if len(value) > MAX_CLIPBOARD_FOLDER_NAME: raise ValueError(f'Folder names are limited to {MAX_CLIPBOARD_FOLDER_NAME} characters.')
    return value


def _clip_id(value, kind='entry'):
    if isinstance(value, bool): raise ValueError(f'Invalid clipboard {kind} id.')
    try: number = int(value)
    except (TypeError, ValueError): raise ValueError(f'Invalid clipboard {kind} id.') from None
    if number < 1 or number > 2 ** 62: raise ValueError(f'Invalid clipboard {kind} id.')
    return number


def _trim_unsorted(db):
    """Keeps the newest MAX_CLIPBOARD_HISTORY never-organized entries. An entry that was ever pinned, titled or filed
    (organized_at set) is only removed by an explicit delete, so deleting a folder or unpinning never loses it later."""
    db.execute("DELETE FROM clipboard_items WHERE organized_at IS NULL AND id NOT IN "
               "(SELECT id FROM clipboard_items WHERE organized_at IS NULL ORDER BY created_at DESC,id DESC LIMIT ?)",
               (MAX_CLIPBOARD_HISTORY,))


def _clip_item(row, preview, text_for_title, query=''):
    chars = row['chars']
    item = {'id': row['id'], 'title': row['title'], 'autoTitle': clipboard_auto_title(text_for_title),
            'preview': preview['text'], 'previewStart': preview['start'],
            'truncated': preview['start'] + len(preview['text']) < chars, 'size': row['size'],
            'lines': (preview['lines'] + 1) if chars else 0, 'created': _iso(row['created_at']),
            'updated': _iso(row['updated_at'] or row['created_at']), 'pinned': row['pinned_at'] is not None,
            'pinnedAt': _iso(row['pinned_at']), 'folderId': row['folder_id'], 'folderName': row['folder_name']}
    if query:
        item['match'] = {'title': query in _casefold(row['title'] or item['autoTitle']),
                         'content': preview['hit'], 'folder': bool(row['folder_name']) and query in _casefold(row['folder_name'])}
    return item


def _preview_rows(db, ids, query):
    """Preview text per id. With a query the preview starts shortly before the first match, so it can be highlighted."""
    out = {}
    for start in range(0, len(ids), 400):
        chunk = ids[start:start + 400]
        marks = ','.join('?' * len(chunk))
        rows = db.execute(
            f"SELECT id,(length(text)-length(replace(text,char(10),''))) AS newlines,"
            f"CASE WHEN ?='' THEN 0 ELSE instr(casefold(text),?) END AS hit,substr(text,1,?) AS head FROM clipboard_items WHERE id IN ({marks})",
            (query, query, CLIPBOARD_PREVIEW_CHARS * 4, *chunk)).fetchall()
        for row in rows:
            hit = row['hit'] or 0
            if hit > CLIPBOARD_PREVIEW_CHARS - 40:
                begin = max(0, hit - 60)
                text = db.execute('SELECT substr(text,?,?) FROM clipboard_items WHERE id=?',
                                  (begin + 1, CLIPBOARD_PREVIEW_CHARS, row['id'])).fetchone()[0]
            else:
                begin, text = 0, row['head'][:CLIPBOARD_PREVIEW_CHARS]
            out[row['id']] = {'text': text, 'start': begin, 'hit': hit > 0, 'lines': row['newlines'], 'head': row['head']}
    return out


def clipboard_current():
    """Latest clipboard entry as {id,text,updated}; empty text when there is no history."""
    with _connect() as db:
        row=db.execute('SELECT id,text,created_at FROM clipboard_items ORDER BY created_at DESC,id DESC LIMIT 1').fetchone()
    if row is None: return {'id':None,'text':'','updated':None}
    return {'id':row['id'],'text':row['text'],'updated':_iso(row['created_at'])}


def clipboard_save(text):
    """Stores text as the current clipboard. Saving the same text as the latest entry only refreshes its time."""
    if not isinstance(text,str): raise ValueError('Clipboard text must be a string.')
    size=len(text.encode('utf-8'))
    if size>MAX_CLIPBOARD_BYTES: raise ValueError('Clipboard text is limited to 10 MiB.')
    now=time.time()
    with _connect() as db:
        latest=db.execute('SELECT id,text FROM clipboard_items ORDER BY created_at DESC,id DESC LIMIT 1').fetchone()
        if latest is not None and latest['text']==text:
            db.execute('UPDATE clipboard_items SET created_at=? WHERE id=?',(now,latest['id']));item_id=latest['id']
        else:
            item_id=db.execute('INSERT INTO clipboard_items(text,size,created_at,updated_at) VALUES(?,?,?,?)',(text,size,now,now)).lastrowid
        _trim_unsorted(db)
    return {'id':item_id,'text':text,'updated':_iso(now)}


def clipboard_list(query='', view='all', folder_id=None, sort='newest', limit=MAX_CLIPBOARD_LIST):
    """Entries for one view, searched across full text, custom or default titles and folder names (case-insensitive).

    Pinned entries come first in every view. Returns items plus folder and view counts for navigation."""
    if not isinstance(query, str): raise ValueError('Search must be text.')
    query = _casefold(query.strip())[:MAX_CLIPBOARD_QUERY]
    if view not in CLIPBOARD_VIEWS: raise ValueError('Unknown clipboard view.')
    if sort not in CLIPBOARD_SORTS: raise ValueError('Unknown sort order.')
    limit = max(1, min(MAX_CLIPBOARD_LIST, int(limit)))
    where, args = [], []
    if view == 'pinned': where.append('i.pinned_at IS NOT NULL')
    elif view == 'unfiled': where.append('i.folder_id IS NULL')
    elif view == 'folder':
        folder_id = _clip_id(folder_id, 'folder'); where.append('i.folder_id=?'); args.append(folder_id)
    direction = 'DESC' if sort == 'newest' else 'ASC'
    with _clip_connect() as db:
        if view == 'folder' and db.execute('SELECT 1 FROM clipboard_folders WHERE id=?', (folder_id,)).fetchone() is None:
            raise ClipboardNotFound('Folder not found.')
        if query:
            # Titles: custom title, or the default title computed from the first part of the text.
            # The default title comes from the text itself, so searching the text covers it.
            where.append("(instr(casefold(i.text),?) OR instr(casefold(i.title),?) OR instr(casefold(coalesce(f.name,'')),?))")
            args += [query, query, query]
        sql = (f'SELECT {_CLIP_COLUMNS} FROM clipboard_items i LEFT JOIN clipboard_folders f ON f.id=i.folder_id '
               f"{'WHERE ' + ' AND '.join(where) if where else ''} "
               f'ORDER BY (i.pinned_at IS NULL), i.created_at {direction}, i.id {direction} LIMIT ?')
        rows = db.execute(sql, (*args, limit + 1)).fetchall()
        more = len(rows) > limit; rows = rows[:limit]
        previews = _preview_rows(db, [row['id'] for row in rows], query)
        current = db.execute('SELECT id,created_at FROM clipboard_items ORDER BY created_at DESC,id DESC LIMIT 1').fetchone()
        counts = db.execute('SELECT COUNT(*) AS total,COUNT(pinned_at) AS pinned,SUM(folder_id IS NULL) AS unfiled FROM clipboard_items').fetchone()
        folders = _folders(db)
    items = [_clip_item(row, previews[row['id']], previews[row['id']]['head'], query) for row in rows]
    return {'items': items, 'more': more, 'folders': folders,
            'counts': {'all': counts['total'], 'pinned': counts['pinned'], 'unfiled': counts['unfiled'] or 0},
            'current': {'id': current['id'], 'created': _iso(current['created_at'])} if current else None}


def clipboard_history(limit=MAX_CLIPBOARD_HISTORY):
    """Newest-first entries (pinned first), kept for callers of the original history API."""
    return clipboard_list(limit=limit)['items']


CLIPBOARD_SCOPES = ('all', 'pinned', 'unfiled', 'folder')
# Only the start of each entry is scanned and returned for agent context, so one 10 MiB entry cannot stall a request.
CLIPBOARD_CONTEXT_SCAN_CHARS = 200_000
MAX_CLIPBOARD_CONTEXT_TERMS = 16


def clipboard_terms(question):
    """Distinct case-folded search terms of two or more word characters, as used by the document index."""
    if not isinstance(question, str): return []
    return list(dict.fromkeys(re.findall(r'[\w-]{2,}', question.casefold())))[:MAX_CLIPBOARD_CONTEXT_TERMS]


def clipboard_candidates(scope='all', folder_id=None, terms=(), limit=20):
    """Clipboard entries ranked for agent context, best first.

    Each term found in the title scores 4 and each occurrence in the scanned text scores 1 (at most 5 per term);
    pinned entries get 2 extra points and newer entries win ties. Without terms, entries are ordered pinned first,
    then newest. With terms, entries matching none of them are left out. Returns dicts with id, title (custom or
    automatic), folder, created, pinned, score, chars (full length) and text (the first CLIPBOARD_CONTEXT_SCAN_CHARS
    characters). A folder that no longer exists simply matches nothing."""
    if scope not in CLIPBOARD_SCOPES: raise ValueError('Unknown clipboard scope.')
    terms = [t for t in (terms or ()) if isinstance(t, str) and t][:MAX_CLIPBOARD_CONTEXT_TERMS]
    limit = max(1, min(50, int(limit)))
    where, args = [], []
    if scope == 'pinned': where.append('i.pinned_at IS NOT NULL')
    elif scope == 'unfiled': where.append('i.folder_id IS NULL')
    elif scope == 'folder':
        where.append('i.folder_id=?'); args.append(_clip_id(folder_id, 'folder'))
    clause = ('WHERE ' + ' AND '.join(where)) if where else ''

    def score(head, title):
        body = (head or '').casefold(); name = (title or '').casefold(); total = 0
        for term in terms:
            if term in name: total += 4
            total += min(5, body.count(term))
        return total

    with _clip_connect() as db:
        db.create_function('clip_score', 2, score, deterministic=True)
        score_sql = 'clip_score(substr(i.text,1,?),i.title)' if terms else '0'
        score_args = (CLIPBOARD_CONTEXT_SCAN_CHARS,) if terms else ()
        rows = db.execute(
            f"SELECT i.id,i.title,i.created_at,i.pinned_at,f.name AS folder_name,length(i.text) AS chars,"
            f"{score_sql} AS raw FROM clipboard_items i LEFT JOIN clipboard_folders f ON f.id=i.folder_id {clause}",
            (*score_args, *args)).fetchall()
        ranked = []
        for row in rows:
            raw = row['raw'] or 0
            if terms and not raw: continue
            ranked.append(((raw + (2 if row['pinned_at'] is not None else 0)) if terms else 0, row))
        ranked.sort(key=lambda pair: (-pair[0], pair[1]['pinned_at'] is None, -(pair[1]['created_at'] or 0), -pair[1]['id']))
        ranked = ranked[:limit]
        heads = {}
        for value, row in ranked:
            heads[row['id']] = db.execute('SELECT substr(text,1,?) FROM clipboard_items WHERE id=?',
                                          (CLIPBOARD_CONTEXT_SCAN_CHARS, row['id'])).fetchone()[0]
    out = []
    for value, row in ranked:
        head = heads.get(row['id']) or ''
        out.append({'id': row['id'], 'title': row['title'] or clipboard_auto_title(head), 'folder': row['folder_name'],
                    'created': _iso(row['created_at']), 'pinned': row['pinned_at'] is not None, 'score': value,
                    'chars': row['chars'], 'text': head})
    return out


def clipboard_item(item_id):
    with _connect() as db:
        row=db.execute('SELECT i.id,i.text,i.size,i.created_at,i.updated_at,i.title,i.pinned_at,i.folder_id,f.name AS folder_name '
                       'FROM clipboard_items i LEFT JOIN clipboard_folders f ON f.id=i.folder_id WHERE i.id=?',(_clip_id(item_id),)).fetchone()
    if row is None: return None
    return {'id':row['id'],'text':row['text'],'size':row['size'],'created':_iso(row['created_at']),
            'updated':_iso(row['updated_at'] or row['created_at']),'title':row['title'],'autoTitle':clipboard_auto_title(row['text']),
            'pinned':row['pinned_at'] is not None,'folderId':row['folder_id'],'folderName':row['folder_name']}


def _require_folder(db, folder_id):
    if folder_id is None: return None
    folder_id = _clip_id(folder_id, 'folder')
    if db.execute('SELECT 1 FROM clipboard_folders WHERE id=?', (folder_id,)).fetchone() is None:
        raise ClipboardNotFound('Folder not found. It may have been deleted on another device.')
    return folder_id


def clipboard_update(item_id, changes):
    """Edits organization only (title, pinned, folderId); the clipboard text itself is never modified."""
    if not isinstance(changes, dict) or not changes: raise ValueError('Nothing to update.')
    unknown = set(changes) - {'title', 'pinned', 'folderId'}
    if unknown: raise ValueError('Only title, pinned and folderId can be changed.')
    item_id = _clip_id(item_id)
    now = time.time(); sets, args = ['updated_at=?', 'organized_at=coalesce(organized_at,?)'], [now, now]
    if 'title' in changes: sets.append('title=?'); args.append(_clean_title(changes['title']))
    if 'pinned' in changes:
        if not isinstance(changes['pinned'], bool): raise ValueError('pinned must be true or false.')
        sets.append('pinned_at=CASE WHEN ? THEN coalesce(pinned_at,?) ELSE NULL END'); args += [changes['pinned'], now]
    with _connect() as db:
        if 'folderId' in changes:
            sets.append('folder_id=?'); args.append(_require_folder(db, changes['folderId']))
        if db.execute(f"UPDATE clipboard_items SET {','.join(sets)} WHERE id=?", (*args, item_id)).rowcount == 0:
            raise ClipboardNotFound('Clipboard entry not found.')
    return clipboard_item(item_id)


def clipboard_bulk(ids, action, folder_id=None):
    """Applies one action to many entries in a single transaction. Missing ids are skipped and reported."""
    if not isinstance(ids, list) or not ids: raise ValueError('Select at least one entry.')
    if len(ids) > MAX_CLIPBOARD_BULK: raise ValueError(f'Select at most {MAX_CLIPBOARD_BULK} entries at once.')
    ids = sorted({_clip_id(value) for value in ids})
    if action not in ('move', 'pin', 'unpin', 'delete'): raise ValueError('Unknown bulk action.')
    marks = ','.join('?' * len(ids)); now = time.time()
    with _connect() as db:
        if action == 'move':
            target = _require_folder(db, folder_id)
            count = db.execute(f'UPDATE clipboard_items SET folder_id=?,updated_at=?,organized_at=coalesce(organized_at,?) WHERE id IN ({marks})', (target, now, now, *ids)).rowcount
        elif action == 'pin':
            count = db.execute(f'UPDATE clipboard_items SET pinned_at=coalesce(pinned_at,?),updated_at=?,organized_at=coalesce(organized_at,?) WHERE id IN ({marks})', (now, now, now, *ids)).rowcount
        elif action == 'unpin':
            count = db.execute(f'UPDATE clipboard_items SET pinned_at=NULL,updated_at=? WHERE id IN ({marks})', (now, *ids)).rowcount
        else:
            count = db.execute(f'DELETE FROM clipboard_items WHERE id IN ({marks})', ids).rowcount
    return {'updated': count, 'missing': len(ids) - count}


def clipboard_delete(item_id):
    with _connect() as db:
        return db.execute('DELETE FROM clipboard_items WHERE id=?',(_clip_id(item_id),)).rowcount>0


def clipboard_clear(scope='unsorted'):
    """Deletes unsorted history. Pinned, filed and titled entries are kept unless scope is 'all'."""
    if scope not in ('unsorted', 'all'): raise ValueError('Unknown clear scope.')
    with _connect() as db:
        if scope == 'all': return db.execute('DELETE FROM clipboard_items').rowcount
        return db.execute("DELETE FROM clipboard_items WHERE pinned_at IS NULL AND folder_id IS NULL AND title=''").rowcount


def _folders(db):
    rows = db.execute('SELECT f.id,f.name,f.created_at,COUNT(i.id) AS count FROM clipboard_folders f '
                      'LEFT JOIN clipboard_items i ON i.folder_id=f.id GROUP BY f.id ORDER BY f.name COLLATE NOCASE,f.id').fetchall()
    return [{'id': r['id'], 'name': r['name'], 'count': r['count'], 'created': _iso(r['created_at'])} for r in rows]


def clipboard_folders():
    with _connect() as db:
        return _folders(db)


def clipboard_folder_create(name):
    name = _clean_folder_name(name); now = time.time()
    with _connect() as db:
        if db.execute('SELECT COUNT(*) FROM clipboard_folders').fetchone()[0] >= MAX_CLIPBOARD_FOLDERS:
            raise ClipboardConflict(f'You can have at most {MAX_CLIPBOARD_FOLDERS} folders.')
        try:
            folder_id = db.execute('INSERT INTO clipboard_folders(name,created_at,updated_at) VALUES(?,?,?)', (name, now, now)).lastrowid
        except sqlite3.IntegrityError:
            raise ClipboardConflict('A folder with this name already exists.') from None
    return {'id': folder_id, 'name': name, 'count': 0, 'created': _iso(now)}


def clipboard_folder_rename(folder_id, name):
    folder_id = _clip_id(folder_id, 'folder'); name = _clean_folder_name(name)
    with _connect() as db:
        try:
            changed = db.execute('UPDATE clipboard_folders SET name=?,updated_at=? WHERE id=?', (name, time.time(), folder_id)).rowcount
        except sqlite3.IntegrityError:
            raise ClipboardConflict('A folder with this name already exists.') from None
        if not changed: raise ClipboardNotFound('Folder not found.')
        row = next(f for f in _folders(db) if f['id'] == folder_id)
    return row


def clipboard_folder_delete(folder_id):
    """Deletes only the folder. Its entries stay in history (moved to Unfiled) and are never deleted."""
    folder_id = _clip_id(folder_id, 'folder')
    with _connect() as db:
        released = db.execute('UPDATE clipboard_items SET folder_id=NULL,updated_at=? WHERE folder_id=?', (time.time(), folder_id)).rowcount
        if db.execute('DELETE FROM clipboard_folders WHERE id=?', (folder_id,)).rowcount == 0:
            raise ClipboardNotFound('Folder not found.')
    return {'deleted': 1, 'released': released}
