"""Authenticated, bounded PTY sessions for MyForever's private Dev page."""
import base64, fcntl, hashlib, hmac, json, os, pty, re, select
import secrets, signal, socket, struct, termios, threading, time, urllib.parse
from collections import deque
import server_logs
import pty_protocol

MAX_SESSIONS=3
# After a restart, requests wait this long (at most) for the shells the host kept running to be mirrored again.
ADOPT_WAIT=8.0
# How long the "shells survive restarts" answer in /api/dev/status is reused before the host is asked again.
PERSISTENT_CACHE=5.0
MAX_BUFFER=1024*1024
MAX_FRAME=256*1024
MAX_INPUT=64*1024
# Input waiting for the shell to read it. A real terminal blocks the typist instead of dropping keystrokes;
# here pastes queue per session (bounded only to protect memory) so nothing is lost when the shell is slow.
MAX_PENDING_INPUT=64*1024*1024
TICKET_TTL=45
AUTH_LEASE=360
# A client that attaches with "renew": true is asked to renew this long before its auth lease expires, so a missed
# client timer (Android pauses timers of a page in the background) does not end in a forced close.
RENEW_HINT=90
# Every client frame renews the controller lease, including the browser's automatic pong to the server ping every
# PING_INTERVAL seconds, so a live tab (even a throttled background one) always renews in time. A phone that drops
# off the network without closing the socket stops renewing and frees the terminal within CONTROLLER_LEASE.
PING_INTERVAL=10
CONTROLLER_LEASE=25
# Without a pong for this long the socket is half-open and is closed (4002).
PONG_TIMEOUT=35
# The `state` message is sent when it changes, and at least this often as a keepalive.
STATE_KEEPALIVE=20
# Close code sent to a socket whose session was taken over by another tab of the same owner ("takeover" ticket).
# Clients must not reconnect on it automatically, or two tabs would fight over the shell.
TAKEN_OVER_CODE=4004
TICKET_PURPOSES=("connect","reauth","takeover")
DETACHED_IDLE=3600
ID_RE=re.compile(r"^[A-Za-z0-9_-]{32,64}$")
GUID="258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

def same_origin(handler):
    raw=handler.headers.get("Origin",""); host=handler.headers.get("Host","")
    try:
        parsed=urllib.parse.urlsplit(raw)
        if (parsed.scheme not in ("http","https") or not parsed.netloc or parsed.netloc.lower()!=host.lower()
            or parsed.path or parsed.query or parsed.fragment or parsed.username or parsed.password): return None
        if handler.headers.get("Sec-Fetch-Site","same-origin").lower() not in ("same-origin","none"): return None
        return parsed.scheme.lower()+"://"+parsed.netloc.lower()
    except ValueError: return None

def termux_shell():
    prefix=os.environ.get("PREFIX","")
    if not prefix:return None
    shell=os.environ.get("SHELL") or os.path.join(prefix,"bin","bash")
    try:
        shell=os.path.realpath(shell); bindir=os.path.realpath(os.path.join(prefix,"bin"))
        if os.path.commonpath((shell,bindir))!=bindir or os.path.basename(shell) not in ("bash","zsh"):return None
        return shell if os.path.isfile(shell) and os.access(shell,os.X_OK) else None
    except (OSError,ValueError):return None

# Server secrets that must not leak into the interactive shell or anything it starts.
SECRET_ENV_KEYS=("TERMUX_SERVER_PASSWORD","TERMUX_SERVER_PASSWORD_FILE","OPENROUTER_API_KEY")
FRAME_DEADLINE=8
# Replay is sent in frames of this size; the socket allows SEND_TIMEOUT for each frame, so a slow mobile
# link no longer drops the connection in the middle of a large replay (it used to allow one second).
REPLAY_CHUNK=32*1024
SEND_TIMEOUT=10
# Flow control (xterm.js flow control guide, extended over the socket). A client that attaches with "flow": true
# acknowledges output after xterm has processed it ({"type":"ack","sequence":N}). Output stops while more than
# FLOW_HIGH bytes are unacknowledged and resumes at FLOW_LOW, so a slow phone never falls minutes behind the shell;
# meanwhile the shell's output waits in the session buffer, as it would in a real terminal.
FLOW_READ=16384
FLOW_STALE=3.0
FLOW_HIGH=256*1024
FLOW_LOW=64*1024
# How far past the trim point to look for a clean place (line start or escape) to begin the buffer.
SAFE_CUT_WINDOW=64*1024
# DEC private modes that change how the browser terminal behaves (cursor keys, cursor visibility,
# alternate screen, mouse reporting, focus events, bracketed paste). They are tracked so a replay that
# starts after the original switch can restore them first.
MODE_RE=re.compile(rb"\x1b\[\?([0-9;]{1,40})([hl])")
TRACKED_MODES=frozenset((1,7,25,47,1000,1002,1003,1004,1005,1006,1015,1047,1049,2004))
MODE_DEFAULTS={7:True,25:True}
ALT_SCREEN_MODES=(1049,1047,47)
FULL_RESET=b"\x1bc"

def apply_modes(modes,data):
    """Updates modes (number -> on/off) from output bytes, in order. A full reset (RIS) clears them."""
    if FULL_RESET in data:
        modes.clear();data=data.rsplit(FULL_RESET,1)[1]
    for match in MODE_RE.finditer(data):
        on=match.group(2)==b"h"
        for part in match.group(1).split(b";"):
            if part.isdigit() and int(part) in TRACKED_MODES:modes[int(part)]=on
    return modes

def mode_prefix(modes):
    """Escape sequences that put a fresh terminal into these modes; the alternate screen goes first."""
    order=[m for m in ALT_SCREEN_MODES if m in modes]+sorted(m for m in modes if m not in ALT_SCREEN_MODES)
    return "".join(f"\x1b[?{m}{'h' if modes[m] else 'l'}" for m in order if modes[m]!=MODE_DEFAULTS.get(m,False)).encode("ascii")

def in_alt_screen(modes):
    return any(modes.get(m) for m in ALT_SCREEN_MODES)

def safe_cut(buf,at):
    """First index >= at where output can start cleanly: after a nearby newline, else at an escape
    sequence, else at a UTF-8 character boundary. Never splits a character or an escape sequence in
    the common cases, so a trimmed replay does not begin with garbage."""
    at=max(0,min(at,len(buf)));end=min(len(buf),at+SAFE_CUT_WINDOW)
    newline=buf.find(b"\n",at,end)
    if newline>=0:return newline+1
    escape=buf.find(b"\x1b",at,end)
    if escape>=0:return escape
    while at<len(buf) and (buf[at]&0xC0)==0x80:at+=1
    return at

def unmask(data,mask):
    """XOR a client frame with its 4-byte mask in one big-integer operation (a per-byte Python loop
    took tens of milliseconds for a 256 KiB paste on a phone)."""
    n=len(data)
    if not n:return b""
    key=(mask*((n+3)//4))[:n]
    return (int.from_bytes(data,"big")^int.from_bytes(key,"big")).to_bytes(n,"big")

def shell_environment(cwd,base=None):
    env={k:v for k,v in (os.environ if base is None else base).items() if k not in SECRET_ENV_KEYS}
    env.update(TERM="xterm-256color",COLORTERM="truecolor",HOME=os.path.expanduser("~"),PWD=cwd,HISTFILE=os.devnull)
    return env

def available_memory_bytes():
    try:
        with open("/proc/meminfo", encoding="ascii") as stream:
            for line in stream:
                if line.startswith("MemAvailable:"):
                    return int(line.split()[1]) * 1024
    except (OSError, ValueError, IndexError):
        return None
    return None

def proc_cwd(pid):
    try:return os.readlink("/proc/"+str(int(pid))+"/cwd")[:512]
    except (OSError,ValueError):return "Unavailable"

def session_processes(sid, active_only=False):
    found=[]
    try:names=os.listdir("/proc")
    except OSError:return found
    for name in names:
        if not name.isdigit():continue
        try:
            with open("/proc/"+name+"/stat",encoding="ascii") as f: stat=f.read()
            fields=stat[stat.rfind(")")+2:].split()
            if int(fields[3])==sid and (not active_only or fields[0]!="Z"):found.append(int(name))
        except (OSError,ValueError,IndexError):pass
    return found

class ControllerBusy(RuntimeError):
    """An existing browser still holds the terminal control lease."""

class TicketStore:
    """Short-lived, single-use WebSocket tickets; retain only token hashes."""
    # Renewals have their own budget: a burst of reconnects or busy retries (which share the connect budget) used to
    # starve them, and the server then closed a working terminal when its auth lease ran out.
    def __init__(self):self.lock=threading.RLock();self.items={};self.issued={"connect":deque(),"reauth":deque()}
    def issue(self,owner,sid,purpose,origin):
        if purpose not in TICKET_PURPOSES or not ID_RE.fullmatch(sid or ""):raise ValueError
        now=time.monotonic();issued=self.issued["reauth" if purpose=="reauth" else "connect"]
        with self.lock:
            while issued and now-issued[0]>60:issued.popleft()
            if len(issued)>=30:raise RuntimeError("Too many terminal authorization requests; wait and retry")
            issued.append(now)
            if len(self.items)>512:self.items={k:v for k,v in self.items.items() if v[4]>now}
            token=secrets.token_urlsafe(32)
            self.items[hashlib.sha256(token.encode()).digest()]=(owner,sid,purpose,origin,now+TICKET_TTL)
            return token
    def consume(self,token,origin,sid=None,purpose=None):
        if not isinstance(token,str) or not 40<=len(token)<=128:return None
        key=hashlib.sha256(token.encode("ascii","ignore")).digest()
        with self.lock:
            item=self.items.get(key)
            if not item or item[4]<time.monotonic() or not hmac.compare_digest(item[3],origin or ""):return None
            if sid is not None and not hmac.compare_digest(item[1],sid):return None
            if purpose is not None and item[2]!=purpose:return None
            self.items.pop(key,None)
            return item

class Session:
    # Backpressure state (see hold_output); class defaults so sessions built without __init__ in tests work too.
    flow_owner=None;flow_cursor=0;flow_seen=0.0
    def __init__(self,owner,shell,cwd):
        self.id=secrets.token_urlsafe(24);self.owner=owner;self.created=time.time();self.born=time.monotonic()
        self.activity=self.born;self.detached=self.born;self.lock=threading.RLock();self.buffer=bytearray()
        self.base=0;self.sequence=0;self.attached=False;self.controller=None;self.replaced=deque(maxlen=8);self.controller_activity=0.0;self.closed=False;self.cleaned=False
        self.exit_code=None;self.reaped=False;self.fd=-1;self.pid=-1
        self.pending=deque();self.pending_bytes=0;self.input_ready=threading.Condition(threading.Lock());self.writer=None
        # base_modes: terminal modes in effect where the buffer starts; modes: in effect now.
        self.base_modes={};self.modes={};self._mode_tail=b"";self.rows=24;self.cols=80
        # The reader thread writes a byte here whenever output arrives, so the WebSocket loop can wait on
        # it with select() and forward keystroke echoes immediately instead of polling.
        # Backpressure for a flow-controlled viewer (`hold_output`): while it is this far behind, the reader stops
        # reading the PTY so the shell blocks on write, like a real terminal, instead of output being trimmed away.
        self.flow_go=threading.Event()
        self.wake_r,self.wake_w=os.pipe()
        for wake_fd in (self.wake_r,self.wake_w):
            fcntl.fcntl(wake_fd,fcntl.F_SETFL,fcntl.fcntl(wake_fd,fcntl.F_GETFL)|os.O_NONBLOCK)
        env=shell_environment(cwd)
        pid,fd=pty.fork()
        if pid==0:
            try:
                os.chdir(cwd)
                os.execve(shell,[shell,"-il"],env)
            except BaseException:os._exit(127)
        self.pid=pid;self.fd=fd
        fcntl.fcntl(fd,fcntl.F_SETFL,fcntl.fcntl(fd,fcntl.F_GETFL)|os.O_NONBLOCK)
        self.resize(24,80)
        self.reader=threading.Thread(target=self._pump,name="myforever-pty-output",daemon=True);self.reader.start()
    def _flow_blocked(self):
        # Only a live viewer counts (its loop refreshes flow_seen at least every second), so a vanished one never
        # blocks the shell for longer than FLOW_STALE.
        return self.flow_owner is not None and time.monotonic()-self.flow_seen<FLOW_STALE and self.sequence-self.flow_cursor>=MAX_BUFFER-FLOW_READ
    def hold_output(self,owner,cursor):
        self.flow_owner=owner;self.flow_cursor=cursor;self.flow_seen=time.monotonic();self.flow_go.set()
    def release_output(self,owner):
        if self.flow_owner==owner:self.flow_owner=None
        self.flow_go.set()
    def _pump(self):
        while not self.closed:
            try:
                if self._flow_blocked():
                    self.flow_go.clear()
                    if self._flow_blocked():self.flow_go.wait(0.5)
                    continue
                ready,_,_=select.select([self.fd],[],[],0.5)
                if not ready:
                    got,status=os.waitpid(self.pid,os.WNOHANG)
                    if got:
                        with self.lock:self.exit_code=os.waitstatus_to_exitcode(status);self.reaped=True;self.closed=True
                    continue
                try:data=os.read(self.fd,FLOW_READ)
                except (BlockingIOError,InterruptedError):continue
                if not data:break
                with self.lock:
                    self.buffer.extend(data);self.sequence+=len(data)
                    # The previous tail is rescanned so a mode switch split across two reads is seen.
                    apply_modes(self.modes,self._mode_tail+data);self._mode_tail=data[-31:]
                    if len(self.buffer)>MAX_BUFFER:
                        cut=safe_cut(self.buffer,len(self.buffer)-MAX_BUFFER)
                        apply_modes(self.base_modes,bytes(self.buffer[:cut]))
                        del self.buffer[:cut];self.base+=cut
                    self.activity=time.monotonic()
                self._wake()
            except (OSError, ValueError):
                break
        try:
            got,status=os.waitpid(self.pid,os.WNOHANG);code=os.waitstatus_to_exitcode(status) if got else None
            if got:self.reaped=True
        except (ChildProcessError,OSError):code=None
        with self.lock:
            if self.exit_code is None:self.exit_code=code
            self.closed=True
        self._wake()
    def _wake(self):
        try:os.write(self.wake_w,b"\0")
        except OSError:pass  # pipe full (a wake is already pending) or closed
    def drain_wake(self):
        try:
            while os.read(self.wake_r,4096):pass
        except OSError:pass
    def resize(self,rows,cols):
        rows=max(5,min(500,int(rows)));cols=max(20,min(1000,int(cols)))
        if self.fd<0 or self.closed:return False
        try:fcntl.ioctl(self.fd,termios.TIOCSWINSZ,struct.pack("HHHH",rows,cols,0,0))
        except OSError:return False
        self.rows,self.cols=rows,cols;return True
    def redraw(self):
        """Ask a full-screen program (vim, htop, an AI CLI) to repaint: briefly change the size, which
        sends SIGWINCH, then restore it. A replay alone cannot rebuild a screen drawn long ago."""
        rows,cols=self.rows,self.cols
        if self.fd<0 or self.closed:return False
        try:fcntl.ioctl(self.fd,termios.TIOCSWINSZ,struct.pack("HHHH",rows,max(20,cols-1),0,0))
        except OSError:return False
        def restore():
            if self.fd>=0 and not self.closed and (self.rows,self.cols)==(rows,cols):self.resize(rows,cols)
        timer=threading.Timer(0.12,restore);timer.daemon=True;timer.start();return True
    def replay(self,cursor):
        """Output for a client that has rendered up to cursor: (data, end sequence, start sequence, gap).
        When the requested start was trimmed, data starts at the buffer base with the terminal modes
        that were active there, and gap is True if the client had output that is now incomplete."""
        with self.lock:
            gap=0<cursor<self.base
            start=max(self.base,min(int(cursor),self.sequence))
            data=bytes(self.buffer[start-self.base:])
            if cursor<self.base:data=mode_prefix(self.base_modes)+data
            return data,self.sequence,start,gap
    def write(self,data):
        """Queues input for the shell in order. Only refuses when the session is gone or the queue is full."""
        if self.fd<0 or self.closed:return False
        if not data:return True
        with self.input_ready:
            if self.pending_bytes+len(data)>MAX_PENDING_INPUT:return False
            self.pending.append(bytes(data));self.pending_bytes+=len(data)
            if self.writer is None:
                self.writer=threading.Thread(target=self._drain,name="myforever-pty-input",daemon=True);self.writer.start()
            self.input_ready.notify()
        self.activity=time.monotonic();return True
    def pending_input(self):
        with self.input_ready:return self.pending_bytes
    def _drain(self):
        while True:
            with self.input_ready:
                while not self.pending and not self.closed:self.input_ready.wait(0.5)
                if self.closed:self.pending.clear();self.pending_bytes=0;return
                chunk=self.pending.popleft()
            view=memoryview(chunk)
            while view and not self.closed:
                try:
                    _,ready,_=select.select([],[self.fd],[],0.5)
                    if not ready:continue
                    n=os.write(self.fd,view[:4096]);view=view[n:]
                except BlockingIOError:continue
                except OSError:
                    with self.input_ready:self.pending.clear();self.pending_bytes=0
                    return
            with self.input_ready:self.pending_bytes-=len(chunk)
            self.activity=time.monotonic()
    def snapshot(self,cursor):
        with self.lock:
            cursor=max(self.base,min(int(cursor),self.sequence))
            return bytes(self.buffer[cursor-self.base:]),self.sequence,self.base
    def foreground(self):
        try:return os.tcgetpgrp(self.fd) if self.fd>=0 else -1
        except OSError:return -1
    def state(self):
        try:fg=os.tcgetpgrp(self.fd) if self.fd>=0 else -1
        except OSError:fg=-1
        return {"id":self.id,"state":"exited" if self.closed else "running","connected":self.attached,
            "cwd":proc_cwd(self.pid),"createdAt":self.created,"sequence":self.sequence}
    def attach(self,takeover=False):
        """Returns a new controller token, or None while another live controller holds the lease.
        With `takeover`, a live controller is replaced; its loop sees `was_replaced` and closes with TAKEN_OVER_CODE."""
        with self.lock:
            now=time.monotonic()
            if self.closed:return None
            if self.attached and now-self.controller_activity<=CONTROLLER_LEASE:
                if not takeover:return None
                self.replaced.append(self.controller)
            self.attached=True;self.controller=secrets.token_hex(12);self.controller_activity=now
            self.activity=now
            return self.controller
    def was_replaced(self,token):
        with self.lock:return token in self.replaced
    def is_controller(self,token):
        with self.lock:return self.attached and self.controller==token
    def touch_controller(self,token):
        with self.lock:
            if not self.attached or self.controller!=token:return False
            self.controller_activity=time.monotonic();return True
    def release_stale_controller(self,now=None):
        with self.lock:
            now=time.monotonic() if now is None else now
            if self.attached and now-self.controller_activity>CONTROLLER_LEASE:
                self.attached=False;self.controller=None;self.controller_activity=0.0;self.detached=now
                return True
            return False
    def detach(self,token):
        with self.lock:
            if self.controller==token:self.attached=False;self.controller=None;self.controller_activity=0.0;self.detached=time.monotonic()
    def _join_io_threads(self):
        """Wait for the reader/writer to leave the fd so a reused descriptor number never gets PTY input."""
        try:
            with self.input_ready:self.input_ready.notify_all()
        except (AttributeError,RuntimeError):pass
        for thread in (getattr(self,"reader",None),getattr(self,"writer",None)):
            if isinstance(thread,threading.Thread) and thread is not threading.current_thread():
                try:thread.join(2)
                except RuntimeError:pass
    def _close_fd(self):
        self._join_io_threads()
        if self.fd>=0:
            try:os.close(self.fd)
            except OSError:pass
            self.fd=-1
        for name in ("wake_r","wake_w"):
            wake_fd=getattr(self,name,-1)
            if wake_fd>=0:
                try:os.close(wake_fd)
                except OSError:pass
                setattr(self,name,-1)
    def _reap(self,timeout=2.0):
        deadline=time.monotonic()+timeout
        while True:
            try:
                got,_=os.waitpid(self.pid,os.WNOHANG)
                if got:self.reaped=True;return True
            except (ChildProcessError,OSError):return False
            if time.monotonic()>=deadline:return False
            time.sleep(.02)
    def terminate(self):
        with self.lock:
            if self.cleaned:return
            self.cleaned=True;self.closed=True;self.attached=False;self.controller=None
        if self.reaped:
            self._close_fd()
            return
        try:fg=os.tcgetpgrp(self.fd) if self.fd>=0 else -1
        except OSError:fg=-1
        groups=set()
        for pid in session_processes(self.pid):
            try:groups.add(os.getpgid(pid))
            except OSError:pass
        groups.add(self.pid)
        if fg>1:groups.add(fg)
        for sig in (signal.SIGHUP,signal.SIGTERM):
            for group in groups:
                try:os.killpg(group,sig)
                except OSError:pass
            time.sleep(.05)
        for group in groups:
            try:os.killpg(group,signal.SIGKILL)
            except OSError:pass
        self._close_fd()
        if not self.reaped:self._reap()

class RemoteSession(Session):
    """A shell that lives in the shell host (pty_host.py), so it survives server restarts.

    The server keeps an exact mirror of the host's output buffer (same sequence numbers and terminal modes), so the
    WebSocket loop, replay, gaps and controller leases work unchanged. Input, resize, redraw and flow control are sent
    to the host. If the host goes away its shells are gone too, and the session reads as exited."""
    def __init__(self,owner,host_state,channel):
        self.id=host_state["id"];self.owner=owner;self.created=host_state.get("createdAt",time.time())
        self.born=time.monotonic();self.activity=self.born;self.detached=self.born;self.lock=threading.RLock()
        self.buffer=bytearray();self.base=0;self.sequence=0;self.attached=False;self.controller=None
        self.replaced=deque(maxlen=8);self.controller_activity=0.0;self.closed=False;self.cleaned=False
        self.exit_code=None;self.reaped=True;self.fd=-1;self.pid=host_state.get("pid",-1)
        self.base_modes={};self.modes={};self._mode_tail=b"";self.rows=host_state.get("rows",24);self.cols=host_state.get("cols",80)
        self.host_state=dict(host_state);self.channel=channel;self._snapshot=None;self._flow_sent=(None,0.0)
        self.lost=False  # the host connection dropped while the shell was still running
        self.disconnected=False  # this server stopped mirroring (shutdown); the shell keeps running in the host
        self.wake_r,self.wake_w=os.pipe()
        for wake_fd in (self.wake_r,self.wake_w):
            fcntl.fcntl(wake_fd,fcntl.F_SETFL,fcntl.fcntl(wake_fd,fcntl.F_GETFL)|os.O_NONBLOCK)
        self.ready=threading.Event()
        self.reader=threading.Thread(target=self._follow,name="myforever-pty-mirror",daemon=True);self.reader.start()
    @classmethod
    def open(cls,owner,host_state,timeout=5.0):
        channel=pty_protocol.connect()
        if channel is None:raise RuntimeError("The shell host is unavailable")
        channel.send_json({"op":"subscribe","id":host_state["id"]})
        session=cls(owner,host_state,channel)
        if not session.ready.wait(timeout):
            session.terminate(host=False);raise RuntimeError("The shell host did not send the terminal output")
        return session
    def _follow(self):
        try:
            while True:
                kind,message=self.channel.recv()
                if kind=="output":
                    self._apply_output(*message)
                elif message.get("type")=="snapshot":
                    self._snapshot=message
                elif message.get("type")=="state":
                    self.host_state.update(message.get("session") or {})
                elif message.get("type")=="exit":
                    with self.lock:self.exit_code=message.get("exitCode");self.closed=True
                    break
                elif message.get("type")=="missing":
                    break
                self._wake()
        except (OSError,EOFError,ValueError):
            # The host connection dropped without the shell exiting: the host restarted, or another client took the
            # subscription. Stop mirroring, but never ask the host to close a shell that may still be running.
            with self.lock:self.lost=self.exit_code is None
        with self.lock:self.closed=True
        self.ready.set();self._wake()
    def _apply_output(self,start,data):
        with self.lock:
            if self._snapshot is not None:
                snapshot=self._snapshot;self._snapshot=None
                self.buffer=bytearray(data);self.base=start;self.sequence=start+len(data)
                self.base_modes={int(k):v for k,v in (snapshot.get("baseModes") or {}).items()}
                self.modes=dict(self.base_modes);apply_modes(self.modes,data);self._mode_tail=data[-31:]
                self.host_state.update(snapshot.get("session") or {});self.ready.set()
            elif start==self.sequence:
                self.buffer.extend(data);self.sequence+=len(data)
                apply_modes(self.modes,self._mode_tail+data);self._mode_tail=data[-31:]
                if len(self.buffer)>MAX_BUFFER:
                    cut=safe_cut(self.buffer,len(self.buffer)-MAX_BUFFER)
                    apply_modes(self.base_modes,bytes(self.buffer[:cut]))
                    del self.buffer[:cut];self.base+=cut
            else:raise ValueError("Output out of order from the shell host")
            self.activity=time.monotonic()
    def _send(self,message):
        if self.closed:return False
        try:self.channel.send_json(message);return True
        except (OSError,ValueError):return False
    def write(self,data):
        if self.closed:return False
        if not data:return True
        self.activity=time.monotonic()
        return self._send({"type":"input","data":bytes(data).decode("utf-8","replace")})
    def pending_input(self):return 0
    def resize(self,rows,cols):
        rows=max(5,min(500,int(rows)));cols=max(20,min(1000,int(cols)))
        if not self._send({"type":"resize","rows":rows,"cols":cols}):return False
        self.rows,self.cols=rows,cols;return True
    def redraw(self):return self._send({"type":"redraw"})
    def hold_output(self,owner,cursor):
        self.flow_owner=owner;self.flow_cursor=cursor;self.flow_seen=time.monotonic()
        last_cursor,last_at=self._flow_sent
        # The host treats a viewer as gone after FLOW_STALE without an update, so refresh well inside that.
        if cursor!=last_cursor or self.flow_seen-last_at>=0.8:
            if self._send({"type":"flow","active":True,"cursor":int(cursor)}):self._flow_sent=(cursor,self.flow_seen)
    def release_output(self,owner):
        if self.flow_owner==owner:
            self.flow_owner=None;self._flow_sent=(None,0.0);self._send({"type":"flow","active":False})
    def foreground(self):return self.host_state.get("foreground",-1)
    def state(self):
        return {"id":self.id,"state":"exited" if self.closed and not self.disconnected else "running","connected":self.attached,
            "cwd":self.host_state.get("cwd","Unavailable"),"createdAt":self.created,"sequence":self.sequence}
    def disconnect(self):
        """Stop mirroring without ending the shell (server shutdown): open sockets close with 1012, not "exited"."""
        with self.lock:self.disconnected=True;self.closed=True;self.attached=False;self.controller=None
        self.channel.close()
    def terminate(self,host=True):
        with self.lock:
            if self.cleaned:return
            self.cleaned=True;self.closed=True;self.attached=False;self.controller=None
        if host and not self.lost:host_request({"op":"close","id":self.id})
        self.channel.close()
        if self.reader is not threading.current_thread():self.reader.join(2)
        for name in ("wake_r","wake_w"):
            wake_fd=getattr(self,name,-1)
            if wake_fd>=0:
                try:os.close(wake_fd)
                except OSError:pass
                setattr(self,name,-1)

class _ServerRestart(Exception):
    """The server is stopping while the shell keeps running in the shell host (close 1012: try again)."""

def host_enabled():
    return os.environ.get("MYFOREVER_PTY_HOST","1")!="0"

def host_request(message,timeout=5.0):
    """One request to the shell host; None when it is unavailable or refused."""
    if not host_enabled():return None
    channel=pty_protocol.connect(timeout=timeout)
    if channel is None:return None
    try:
        channel.sock.settimeout(timeout);channel.send_json(message);kind,reply=channel.recv()
        return reply if kind=="json" else None
    except (OSError,EOFError,ValueError):return None
    finally:channel.close()

class TerminalManager:
    def __init__(self):
        self.lock=threading.RLock();self.sessions={};self.tickets=TicketStore();self.shell=termux_shell()
        self.stop_event=threading.Event();self.creating=0;self._persistent=(0.0,False)
        # Set once the shells the host kept running are mirrored again, so a reloaded page never sees an empty list
        # (and opens a new shell) in the seconds after a server restart.
        self.adopted=threading.Event()
        if os.environ.get("MYFOREVER_IN_PTY_HOST")=="1":
            # Imported by the shell host for Session and the limits only: it is not a gateway.
            self.adopted.set();return
        threading.Thread(target=self._sweep,name="myforever-dev-sweeper",daemon=True).start()
        if host_enabled():threading.Thread(target=self._adopt,name="myforever-pty-adopt",daemon=True).start()
        else:self.adopted.set()
        server_logs.record("terminal.gateway_started",action="startup",outcome="ready" if self.shell else "unavailable")
    def _adopt(self):
        """After a server restart, mirror the shells the host kept running."""
        try:self._adopt_all()
        finally:self.adopted.set()
    def _ready(self):
        """Wait (bounded) for adoption after a restart; afterwards this returns at once."""
        self.adopted.wait(ADOPT_WAIT)
    def _adopt_all(self):
        reply=host_request({"op":"list"})
        if not reply or not reply.get("ok"):return
        adopted=0
        for state in reply.get("sessions") or []:
            owner=state.get("owner")
            if not isinstance(owner,str) or not ID_RE.fullmatch(state.get("id") or "") or state.get("state")=="exited":continue
            with self.lock:
                if state["id"] in self.sessions:continue
            try:session=RemoteSession.open(owner,state)
            except RuntimeError:continue
            with self.lock:self.sessions[session.id]=session
            adopted+=1
        if adopted:server_logs.record("terminal.sessions_adopted",action="startup",outcome="success",item_count=adopted)
    def persistent(self):
        """True when new shells go to the shell host and survive server restarts (asked at most every few seconds)."""
        if not host_enabled():return False
        checked,value=self._persistent
        if checked and time.monotonic()-checked<PERSISTENT_CACHE:return value
        value=bool(host_request({"op":"list"},timeout=1.0))
        self._persistent=(time.monotonic(),value);return value
    def status(self):
        with self.lock:active=sum(not s.closed for s in self.sessions.values())
        available=available_memory_bytes()
        return {"available":bool(self.shell),"shell":os.path.basename(self.shell) if self.shell else None,"persistentSessions":self.persistent(),
            "activeSessions":active,"maximumSessions":MAX_SESSIONS,"availableMemoryBytes":available,
            "memoryPressure":available is not None and available<128*1024*1024}
    def list(self,owner):
        self._ready()
        with self.lock:sessions=[s for s in self.sessions.values() if s.owner==owner]
        return sorted((s.state() for s in sessions),key=lambda x:x["createdAt"])
    def get(self,owner,sid):
        if not ID_RE.fullmatch(sid or ""):return None
        self._ready()
        with self.lock:s=self.sessions.get(sid)
        return s if s and hmac.compare_digest(s.owner,owner) else None
    def create(self,owner):
        if not self.shell or not os.path.isdir(os.environ.get("PREFIX","")):raise RuntimeError("Termux shell is unavailable")
        available=available_memory_bytes()
        if available is not None and available<128*1024*1024:raise RuntimeError("Available memory is below the 128 MiB terminal safety threshold")
        cwd=os.path.expanduser("~")
        if not os.path.isdir(cwd):raise RuntimeError("Termux home directory is unavailable")
        self._ready()
        with self.lock:
            self._prune()
            if sum(not s.closed for s in self.sessions.values())+self.creating>=MAX_SESSIONS:raise RuntimeError("Terminal session limit reached; close an unused session first")
            self.creating+=1  # reserve the slot; the shell host round trips happen outside the lock
        try:s=self._new_session(owner,cwd)
        finally:
            with self.lock:self.creating-=1
        with self.lock:self.sessions[s.id]=s
        server_logs.record("terminal.session_created",action="create",outcome="success")
        return s.state()
    def _new_session(self,owner,cwd):
        """In the shell host when it is running (survives restarts), otherwise in this process."""
        if host_enabled():
            reply=host_request({"op":"create","owner":owner})
            if reply and reply.get("ok"):
                try:return RemoteSession.open(owner,reply["session"])
                except RuntimeError:
                    # Never leave a shell running in the host that nothing mirrors (it would hold a session slot).
                    host_request({"op":"close","id":reply["session"].get("id")});raise
            if reply and reply.get("error"):raise RuntimeError(reply["error"])
        return Session(owner,self.shell,cwd)
    def close(self,owner,sid):
        s=self.get(owner,sid)
        if not s:return False
        s.terminate()
        with self.lock:self.sessions.pop(sid,None)
        server_logs.record("terminal.session_terminated",action="terminate",outcome="success");return True
    def issue(self,owner,sid,purpose,origin):
        """`takeover` skips the busy check: the owner explicitly moves control from another tab to this one."""
        s=self.get(owner,sid)
        if not s or s.closed:raise ValueError
        if purpose=="connect" and s.attached and time.monotonic()-s.controller_activity<=CONTROLLER_LEASE:
            raise ControllerBusy("This terminal is still controlled by another browser connection.")
        return self.tickets.issue(owner,sid,purpose,origin)
    def _prune(self):
        for sid,s in list(self.sessions.items()):
            if s.closed:s.terminate();self.sessions.pop(sid,None)
    def shutdown(self):
        self.stop_event.set()
        with self.lock:sessions=list(self.sessions.values())
        for session in sessions:
            # Shells in the shell host keep running for the next server; only in-process shells end here.
            if isinstance(session,RemoteSession):session.disconnect()
            else:self.close(session.owner,session.id)
        server_logs.record("terminal.gateway_stopped",action="shutdown",outcome="complete")
    def _sweep(self):
        while not self.stop_event.wait(30):
            now=time.monotonic()
            with self.lock:sessions=list(self.sessions.values())
            for s in sessions:
                if s.release_stale_controller(now):
                    server_logs.record("terminal.controller_stale",action="detach",outcome="reclaimed",session_ref=s.id[:8],connection_state="RECONNECTING",disconnect_reason="heartbeat_lease_expired")
                fg=s.foreground()
                children=session_processes(s.pid,active_only=True) if not s.closed else []
                active_command=any(pid!=s.pid for pid in children)
                idle=(not s.closed and not s.attached and fg==s.pid and not active_command
                      and now-s.detached>=DETACHED_IDLE and now-s.activity>=DETACHED_IDLE)
                if s.closed or idle:self.close(s.owner,s.id)

MANAGER=TerminalManager()

def shutdown():
    MANAGER.shutdown()

def _send(sock,opcode,payload=b""):
    n=len(payload)
    if n<126:h=bytes((0x80|opcode,n))
    elif n<65536:h=bytes((0x80|opcode,126))+struct.pack("!H",n)
    else:h=bytes((0x80|opcode,127))+struct.pack("!Q",n)
    sock.sendall(h+payload)
def _exact(sock,n,deadline):
    """Read exactly n bytes by `deadline`. Waits with select(), so the (longer) socket send timeout
    never stretches how long a stalled client frame can hold up the connection."""
    out=bytearray()
    while len(out)<n:
        remaining=deadline-time.monotonic()
        if remaining<=0:raise TimeoutError
        if not select.select([sock],[],[],min(remaining,1.0))[0]:continue
        try:part=sock.recv(n-len(out))
        except (socket.timeout,BlockingIOError,InterruptedError):
            continue
        if not part:raise EOFError
        out.extend(part)
    return bytes(out)
def _read(sock):
    deadline=time.monotonic()+FRAME_DEADLINE;a,b=_exact(sock,2,deadline)
    if a&0x70 or not a&0x80 or not b&0x80:raise ValueError("Invalid frame")
    op,n=a&15,b&127
    if n==126:n=struct.unpack("!H",_exact(sock,2,deadline))[0]
    elif n==127:n=struct.unpack("!Q",_exact(sock,8,deadline))[0]
    if n>MAX_FRAME or (op>=8 and n>125):raise ValueError("Frame too large")
    mask=_exact(sock,4,deadline)
    return op,unmask(_exact(sock,n,deadline),mask)

def flow_allowance(sent,acked,paused):
    """(bytes that may be sent now, paused) for a flow-controlled socket; None means no limit."""
    inflight=max(0,sent-acked)
    if paused and inflight>FLOW_LOW:return 0,True
    if inflight>=FLOW_HIGH:return 0,True
    return FLOW_HIGH-inflight,False

def limit_output(data,start,end,allowance):
    """Cut replay data (which may begin with a mode prefix outside the stream) to `allowance` stream bytes.
    Returns (data, new end). The client's terminal parses a stream, so a cut inside a character is harmless."""
    if allowance is None or end-start<=allowance:return data,end
    prefix=len(data)-(end-start)
    return data[:prefix+allowance],start+allowance

def _send_output(sock,data,end):
    """Binary frames of at most REPLAY_CHUNK bytes, each prefixed with the sequence at its end. The first
    frame may carry a mode prefix that is not part of the output stream; sequences still end at `end`."""
    start=end-len(data)
    for offset in range(0,len(data),REPLAY_CHUNK):
        chunk=data[offset:offset+REPLAY_CHUNK]
        _send(sock,2,struct.pack("!Q",max(0,start+offset+len(chunk)))+chunk)

GAP_NOTICE=json.dumps({"type":"notice","reset":True,"message":"Reconnected. Output written while you were away was longer than the 1 MiB replay buffer, so the terminal shows its most recent part."},separators=(",",":")).encode()

def _lost_control(sock,session,control):
    """Another connection holds the session now. A takeover is announced with TAKEN_OVER_CODE so the client
    stops reconnecting; a reclaimed stale lease keeps the historical 4001 (logged only, transport just closes)."""
    if not session.was_replaced(control):return "controller_lease_reclaimed",4001
    try:_send(sock,8,struct.pack("!H",TAKEN_OVER_CODE)+b"taken over")
    except OSError:pass
    return "controller_taken_over",TAKEN_OVER_CODE

def websocket(handler):
    origin=same_origin(handler)
    offered=[x.strip() for x in handler.headers.get("Sec-WebSocket-Protocol","").split(",")]
    ticket=next((x[7:] for x in offered if x.startswith("ticket.")),"")
    key=handler.headers.get("Sec-WebSocket-Key","")
    connection={x.strip().lower() for x in handler.headers.get("Connection","").split(",")}
    try:good_key=len(base64.b64decode(key,validate=True))==16
    except (ValueError,base64.binascii.Error):good_key=False
    claim=MANAGER.tickets.consume(ticket,origin) if origin else None
    if (handler.command!="GET" or handler.headers.get("Upgrade","").lower()!="websocket" or "upgrade" not in connection
        or handler.headers.get("Sec-WebSocket-Version")!="13" or not good_key or not claim
        or "myforever-dev-v1" not in offered or claim[2] not in ("connect","takeover")):
        server_logs.record("terminal.websocket_rejected",handler.client_address[0],outcome="rejected",auth_result="rejected",connection_state="AUTHENTICATING",disconnect_reason="invalid_ticket_or_origin")
        handler.reply(403,b"Terminal connection was not authorized");return
    session=MANAGER.get(claim[0],claim[1])
    if not session:handler.reply(410,b"Terminal session is no longer available");return
    takeover=claim[2]=="takeover"
    control=session.attach(takeover=takeover)
    if control and takeover:
        session._wake()  # let the replaced connection's loop notice at once instead of after its select timeout
        server_logs.record("terminal.controller_takeover",handler.client_address[0],action="takeover",outcome="success",auth_result="authorized",session_ref=session.id[:8],connection_state="CONNECTING")
    if not control:
        server_logs.record("terminal.websocket_rejected",handler.client_address[0],outcome="controller_busy",auth_result="authorized",session_ref=session.id[:8],connection_state="CONNECTING",disconnect_reason="controller_lease_active")
        handler.reply(409,b"This terminal session is already controlled in another tab");return
    session_ref=session.id[:8]
    accept=base64.b64encode(hashlib.sha1((key+GUID).encode("ascii")).digest()).decode("ascii")
    server_logs.record("terminal.websocket_opened",handler.client_address[0],outcome="authorized",auth_result="authorized",session_ref=session_ref,connection_state="CONNECTING")
    handler.protocol_version="HTTP/1.1"
    reason="transport_closed";close_code=1006;flow=False
    try:
        handler.send_response(101,"Switching Protocols")
        for name,value in (("Upgrade","websocket"),("Connection","Upgrade"),("Sec-WebSocket-Accept",accept),("Sec-WebSocket-Protocol","myforever-dev-v1"),("Cache-Control","no-store")):handler.send_header(name,value)
        handler.end_headers();handler.wfile.flush();handler.connection.settimeout(SEND_TIMEOUT)
        try:handler.connection.setsockopt(socket.IPPROTO_TCP,socket.TCP_NODELAY,1)  # no Nagle delay on keystroke echoes
        except OSError:pass
        _send(handler.connection,1,json.dumps({"type":"ready","session":session.state()},separators=(",",":")).encode())
        opcode,payload=_read(handler.connection);initial=json.loads(payload.decode("utf-8"))
        if opcode!=1 or not isinstance(initial,dict) or initial.get("type")!="attach":raise ValueError("Attach required")
        cursor=initial.get("cursor",0)
        if not isinstance(cursor,int) or cursor<0 or cursor>session.sequence:raise ValueError("Invalid cursor")
        # Only clients that ask for flow control get it; older pages (dev.html, an old React tab) never send acks.
        flow=initial.get("flow") is True
        renew_hint=initial.get("renew") is True;hinted=False
        # A fresh page (cursor 0) simply gets the newest output; only a client that already showed output
        # and missed some is told, and asked to clear first so old and new output do not run together.
        replay,sequence,start,gap=session.replay(cursor);cursor=sequence
        # The attach replay (at most MAX_BUFFER) counts as acknowledged: the client only starts acking once it has the
        # `attached` message, so acks for the replay itself could be lost and leave the output paused for good.
        acked=sequence;paused=False
        if gap:_send(handler.connection,1,GAP_NOTICE)
        _send_output(handler.connection,replay,sequence)
        if in_alt_screen(session.modes):session.redraw()
        auth_until=time.monotonic()+AUTH_LEASE;ping_at=time.monotonic()+PING_INTERVAL;last_pong=time.monotonic();last_state=0;sent_state=None
        attached={"type":"attached","session":session.state(),"sequence":cursor}
        if flow:attached["flow"]=True  # confirms the client may send acks
        _send(handler.connection,1,json.dumps(attached,separators=(",",":")).encode())
        while not session.closed:
            if not session.is_controller(control):
                reason,close_code=_lost_control(handler.connection,session,control);break
            now=time.monotonic();allowance=None
            if flow:allowance,paused=flow_allowance(cursor,acked,paused);session.hold_output(control,cursor)
            if allowance!=0 and session.sequence>cursor:
                data,end,start,gap=session.replay(cursor)
                if gap:
                    _send(handler.connection,1,GAP_NOTICE)
                    acked=start  # the client clears its screen; older output will never be acknowledged
                data,end=limit_output(data,start,end,allowance)
                if data:_send_output(handler.connection,data,end);cursor=end
            if now>=auth_until:
                reason="auth_lease_expired";close_code=1008;_send(handler.connection,8,struct.pack("!H",close_code));break
            if renew_hint and not hinted and auth_until-now<=RENEW_HINT:
                _send(handler.connection,1,b'{"type":"renew"}');hinted=True
            if now>=ping_at:
                if now-last_pong>PONG_TIMEOUT:
                    reason="heartbeat_timeout";close_code=4002;_try_close(handler.connection,close_code);break
                _send(handler.connection,9,struct.pack("!I",int(now)&0xffffffff));ping_at=now+PING_INTERVAL
            if now-last_state>=2:
                current=session.state()
                if state_due(sent_state,current,last_state,now):
                    _send(handler.connection,1,json.dumps({"type":"state","session":current,"sequence":cursor},separators=(",",":")).encode());sent_state=current;last_state=now
                elif not sent_state:last_state=now
            # The wake pipe is watched even while paused, so a takeover or the shell exiting is seen at once.
            wake=session.wake_r
            try:
                readable,_,_=select.select([handler.connection]+([wake] if wake>=0 else []),[],[],1.0)
            except (OSError,ValueError):reason="transport_error";break
            if wake>=0 and wake in readable:session.drain_wake()
            if handler.connection not in readable:continue
            try:opcode,payload=_read(handler.connection)
            except TimeoutError:
                # select() saw data, so part of a frame was consumed; the stream cannot be resynchronised.
                reason="frame_timeout";close_code=1002
                try:_send(handler.connection,8,struct.pack("!H",close_code))
                except OSError:pass
                break
            if not session.touch_controller(control):
                reason,close_code=_lost_control(handler.connection,session,control);break
            if opcode==8:
                reason="client_close";close_code=1000
                try:_send(handler.connection,8,payload[:125])
                except OSError:pass
                break
            if opcode==9:_send(handler.connection,10,payload[:125]);continue
            if opcode==10:last_pong=time.monotonic();continue
            if opcode!=1:raise ValueError("Invalid terminal message")
            message=json.loads(payload.decode("utf-8"))
            if not isinstance(message,dict):raise ValueError("Invalid terminal message")
            kind=message.get("type")
            if kind=="input":
                value=message.get("data")
                if not isinstance(value,str) or len(value.encode("utf-8"))>MAX_INPUT:
                    _send(handler.connection,1,b'{"type":"error","message":"Input is limited to 64 KiB per message; send larger pastes in chunks."}')
                    continue
                if not session.write(value.encode("utf-8")):_send(handler.connection,1,b'{"type":"error","message":"Terminal input could not be delivered."}')
            elif kind=="resize":
                rows,cols=message.get("rows"),message.get("cols")
                if not isinstance(rows,int) or not isinstance(cols,int):raise ValueError("Invalid terminal size")
                session.resize(rows,cols)
            elif kind=="ack":
                # Invalid, stale or future acks are ignored: they must never close a working terminal.
                value=message.get("sequence")
                if flow and isinstance(value,int) and not isinstance(value,bool) and acked<value<=cursor:acked=value
            elif kind=="heartbeat":
                _send(handler.connection,1,json.dumps({"type":"heartbeat","at":message.get("at")},separators=(",",":")).encode())
            elif kind=="reauth":
                renewed=MANAGER.tickets.consume(message.get("ticket",""),origin,session.id,"reauth")
                if not renewed or renewed[0]!=session.owner:
                    reason="reauth_rejected";close_code=1008;server_logs.record("terminal.auth_refresh",handler.client_address[0],outcome="rejected",auth_result="rejected",session_ref=session_ref,connection_state="CONNECTED",disconnect_reason=reason)
                    _send(handler.connection,8,struct.pack("!H",close_code));break
                auth_until=time.monotonic()+AUTH_LEASE;hinted=False
                server_logs.record("terminal.auth_refresh",handler.client_address[0],outcome="success",auth_result="authorized",session_ref=session_ref,connection_state="CONNECTED")
                _send(handler.connection,1,b'{"type":"authorized"}')
            else:raise ValueError("Unsupported terminal message")
        else:
            if getattr(session,"disconnected",False):
                # This server is shutting down but the shell lives on in the shell host: tell the browser to come back.
                raise _ServerRestart
            # The shell exited: send output it wrote just before exiting, the final state, then a normal close.
            data,end,_,gap=session.replay(cursor)
            if gap:_send(handler.connection,1,GAP_NOTICE)
            _send_output(handler.connection,data,end)
            _send(handler.connection,1,json.dumps({"type":"state","session":session.state(),"sequence":end},separators=(",",":")).encode())
            reason="session_exited";close_code=1000;_send(handler.connection,8,struct.pack("!H",close_code))
    except _ServerRestart:
        reason="server_restart";close_code=1012;_try_close(handler.connection,close_code)
    except TimeoutError:
        # A send that could not finish in SEND_TIMEOUT: the client stopped reading. Tell it why, if it still can.
        reason="send_timeout";close_code=1011;_try_close(handler.connection,close_code)
    except (OSError,EOFError):reason="transport_error"
    except (ValueError,UnicodeError,json.JSONDecodeError):reason="invalid_protocol_message";close_code=1002
    finally:
        if flow:session.release_output(control)
        session.detach(control);handler.close_connection=True
        server_logs.record("terminal.websocket_closed",handler.client_address[0],outcome="closed",session_ref=session_ref,connection_state="RECONNECTING",disconnect_reason=reason,close_code=close_code)

def state_due(previous,current,last_sent,now):
    """True when the `state` message must go out: it changed, or STATE_KEEPALIVE passed since the last one."""
    return previous!=current or now-last_sent>=STATE_KEEPALIVE

def _try_close(connection,code):
    """Best-effort close frame on a socket that may be stalled; never blocks for more than a second."""
    try:
        connection.settimeout(1);_send(connection,8,struct.pack("!H",code))
    except OSError:pass

def api_status(handler):handler.json_reply(200,MANAGER.status())
def api_sessions(handler,owner="admin"):handler.json_reply(200,{"sessions":MANAGER.list(owner)})
def create_session(handler,data,owner="admin"):
    if not same_origin(handler):handler.json_reply(403,{"error":"Terminal requests must come from this YouNode site."});return
    if data:handler.json_reply(400,{"error":"Terminal session creation accepts no command or path."});return
    try:handler.json_reply(201,MANAGER.create(owner))
    except RuntimeError as exc:handler.json_reply(503,{"error":str(exc)})
    except OSError:handler.json_reply(503,{"error":"The Termux shell could not be started."})
def issue_ticket(handler,data,owner="admin"):
    origin=same_origin(handler)
    if not origin:handler.json_reply(403,{"error":"Terminal requests must come from this YouNode site."});return
    try:
        sid=data.get("sessionId");purpose=data.get("purpose","connect")
        value=MANAGER.issue(owner,sid,purpose,origin)
        server_logs.record("terminal.auth_ticket",handler.client_address[0],action=purpose,outcome="issued",auth_result="authorized",session_ref=sid[:8] if isinstance(sid,str) and ID_RE.fullmatch(sid) else None,connection_state="AUTHENTICATING")
        handler.json_reply(200,{"ticket":value,"expiresInSeconds":TICKET_TTL})
    except ValueError:
        server_logs.record("terminal.auth_ticket",handler.client_address[0],action="issue",outcome="rejected",auth_result="rejected",connection_state="AUTHENTICATING",disconnect_reason="session_unavailable")
        handler.json_reply(404,{"error":"Terminal session is unavailable."})
    except ControllerBusy as exc:
        sid=data.get("sessionId")
        server_logs.record("terminal.auth_ticket",handler.client_address[0],action="connect",outcome="busy",auth_result="authorized",session_ref=sid[:8] if isinstance(sid,str) and ID_RE.fullmatch(sid) else None,connection_state="RECONNECTING",disconnect_reason="controller_lease_active")
        handler.json_reply(409,{"error":str(exc)})
    except RuntimeError as exc:handler.json_reply(429,{"error":str(exc)})
def close_session(handler,sid,owner="admin"):
    if not same_origin(handler):handler.json_reply(403,{"error":"Terminal requests must come from this YouNode site."});return
    if not MANAGER.close(owner,sid):handler.json_reply(404,{"error":"Terminal session is unavailable."});return
    handler.json_reply(200,{"closed":True})
