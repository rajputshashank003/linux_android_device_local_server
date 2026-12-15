import { backoffDelay, readFrameSequence, resolveAttachCursor, splitTerminalInput, utf8Length } from './helpers';
import { Keepalive, statusOf } from './keepalive';
import {
	BUSY_RETRY_MS,
	HANDSHAKE_TIMEOUT_MS,
	MAX_BUSY_ATTEMPTS,
	MAX_HANDSHAKE_FAILURES,
	MAX_QUEUED_INPUT_BYTES,
	ACK_MIN_BYTES,
	PROTOCOL,
	AUTH_MESSAGE,
	BUSY_MESSAGE,
	OFFLINE_MESSAGE,
	SOCKET_OPEN,
	TAKEN_OVER_CODE,
	TAKEN_OVER_MESSAGE,
	closeMessage,
	messageOf,
	silenceSocket,
	type ConnectionDeps,
	type ConnectionEvents,
	type ConnectionStatus,
	type SessionSnapshot,
} from './protocol';

/**
 * One PTY WebSocket per page, following the dev_terminal.py protocol:
 * ticket → socket (subprotocols myforever-dev-v1 + ticket.<t>) → server `ready` → exactly one `attach {cursor}`
 * → binary replay frames (8-byte big-endian end sequence + bytes) → `attached`. While attached, `Keepalive`
 * sends heartbeats and renews the auth lease (server AUTH_LEASE = 360 s).
 *
 * Busy (409) shows `busy` at once (with a take-over offer) while retrying quietly. A `takeover` ticket moves the
 * session here; the tab that lost it is closed with TAKEN_OVER_CODE and stays `taken` (no reconnect fight) until
 * the user takes it back. Scheduled retries wait while the page is hidden or offline; `resume()` runs them at once.
 *
 * Invariants: at most one live socket; a replaced socket is neutralised (handlers removed) before it is closed,
 * so its late `onclose` can never change state; every async step checks a generation counter.
 * The replay cursor lives in memory, tied to the session whose output is on screen: after a reload the terminal
 * is empty, so a full replay (cursor 0) is the correct start.
 */

export * from './protocol';

export class TerminalConnection {
	private readonly events: ConnectionEvents;
	private readonly deps: ConnectionDeps;
	private socket: WebSocket | null = null;
	private keepalive: Keepalive | null = null;
	private sessionId = '';
	private generation = 0;
	private pending = false;
	private attempt = 0;
	private busyAttempts = 0;
	private handshakeFailures = 0;
	private attached = false;
	/** The server confirmed flow control for this socket: drawn output must be acknowledged. */
	private flow = false;
	private acked = 0;
	/** Highest sequence xterm has processed on this socket (kept even before `attached`, so no ack is lost). */
	private processed = 0;
	private attachCursor = -1;
	private forceFullReplay = false;
	private fatal = false;
	/** The next ticket asks the server to take the session over from another tab. */
	private takeoverNext = false;
	/** A retry came due while hidden/offline; `resume()` runs it. */
	private parked = false;
	private disposed = false;
	private rendered = { id: '', sequence: 0 };
	private size: { cols: number; rows: number } | null = null;
	private lastSize = '';
	private status: ConnectionStatus = 'idle';
	private queue: string[] = [];
	private queuedBytes = 0;
	private retryTimer = 0;
	private handshakeTimer = 0;

	constructor(events: ConnectionEvents, deps: ConnectionDeps) {
		this.events = events;
		this.deps = deps;
	}

	get currentStatus(): ConnectionStatus {
		return this.status;
	}

	/** Output sequence already written to the terminal for the current session. */
	get renderedSequence(): number {
		return this.rendered.sequence;
	}

	/** Switches to (or re-opens) a session. Output is reset only when the session changes. */
	open(id: string): void {
		this.invalidate();
		this.resetLimits();
		this.clearQueue();
		this.sessionId = id;
		if (!id) {
			this.setStatus('idle');
			return;
		}
		if (this.rendered.id !== id) {
			this.rendered = { id, sequence: 0 };
			this.events.onReset();
		}
		void this.connect();
	}

	/** Detaches from the current session (e.g. before terminate). Stale sockets can no longer change state. */
	close(): void {
		this.invalidate();
		this.clearQueue();
		this.sessionId = '';
		this.rendered = { id: '', sequence: 0 };
		this.setStatus('idle');
	}

	/** Manual retry: drops any socket, clears limits and connects now. */
	retry(): void {
		if (this.disposed || !this.sessionId) return;
		this.invalidate();
		this.resetLimits();
		void this.connect();
	}

	/** Takes the session over from another tab of the same owner; the server closes that tab's socket (4004). */
	takeOver(): void {
		if (this.disposed || !this.sessionId) return;
		this.invalidate();
		this.resetLimits();
		this.takeoverNext = true;
		this.setStatus('connecting');
		void this.connect();
	}

	/** Tab became visible / network came back: verify the socket or reconnect immediately. */
	resume(): void {
		if (this.disposed || !this.sessionId || this.fatal) return;
		if (this.socket && this.attached && this.socket.readyState === SOCKET_OPEN) {
			this.keepalive?.probe();
			return;
		}
		if (this.parked || this.status === 'reconnecting' || this.status === 'offline') {
			this.clearRetry();
			void this.connect();
		}
	}

	/** The browser reported it went offline: probe a live socket, or show the offline state while retrying. */
	offline(): void {
		if (!this.sessionId) return;
		if (this.attached) this.keepalive?.probe();
		else if (this.status === 'reconnecting') this.setStatus('offline', OFFLINE_MESSAGE);
	}

	dispose(): void {
		this.disposed = true;
		this.invalidate();
		this.clearQueue();
	}

	/**
	 * Sends input in ≤16 KiB UTF-8-safe chunks, in order. While (re)connecting, a little input is queued and
	 * flushed after `attached`. Returns false when the input could not be sent or queued.
	 */
	send(data: string): boolean {
		if (!data) return false;
		const socket = this.socket;
		if (socket && this.attached && socket.readyState === SOCKET_OPEN) {
			for (const chunk of splitTerminalInput(data)) socket.send(JSON.stringify({ type: 'input', data: chunk }));
			return true;
		}
		const waiting = this.status === 'connecting' || this.status === 'reconnecting' || this.status === 'offline';
		const size = utf8Length(data);
		if (!this.sessionId || !waiting || this.queuedBytes + size > MAX_QUEUED_INPUT_BYTES) return false;
		this.queue.push(data);
		this.queuedBytes += size;
		return true;
	}

	/**
	 * xterm has processed output up to `sequence`. With flow control the server stops sending while too much is
	 * unacknowledged, so the screen never falls far behind the shell. Acks are sent in ≥16 KiB steps.
	 */
	acknowledge(sequence: number, force = false): void {
		if (sequence > this.processed && sequence <= this.rendered.sequence) this.processed = sequence;
		const socket = this.socket;
		if (!this.flow || !socket || !this.attached || socket.readyState !== SOCKET_OPEN) return;
		if (this.processed - this.acked < (force ? 1 : ACK_MIN_BYTES)) return;
		this.acked = this.processed;
		socket.send(JSON.stringify({ type: 'ack', sequence: this.acked }));
	}

	/** Records the size and sends it if it changed (de-duplicated). */
	resize(cols: number, rows: number, force = false): void {
		if (cols < 1 || rows < 1) return;
		this.size = { cols, rows };
		const socket = this.socket;
		if (!socket || !this.attached || socket.readyState !== SOCKET_OPEN) return;
		const key = `${cols}x${rows}`;
		if (!force && key === this.lastSize) return;
		this.lastSize = key;
		socket.send(JSON.stringify({ type: 'resize', cols, rows }));
	}

	private setStatus(status: ConnectionStatus, message = ''): void {
		this.status = status;
		this.events.onStatus(status, message);
	}

	private resetLimits(): void {
		this.fatal = false;
		this.attempt = 0;
		this.busyAttempts = 0;
		this.handshakeFailures = 0;
		this.forceFullReplay = false;
		this.takeoverNext = false;
	}

	private clearQueue(): void {
		this.queue = [];
		this.queuedBytes = 0;
	}

	private clearRetry(): void {
		window.clearTimeout(this.retryTimer);
		this.retryTimer = 0;
	}

	/** Removes every handler before closing, so a replaced socket is inert. */
	private neutralize(socket: WebSocket): void {
		silenceSocket(socket);
		if (this.socket === socket) this.socket = null;
		this.attached = false;
		this.flow = false;
		this.keepalive?.stop();
		this.keepalive = null;
		window.clearTimeout(this.handshakeTimer);
	}

	private invalidate(): void {
		this.generation++;
		this.pending = false;
		this.clearRetry();
		if (this.socket) this.neutralize(this.socket);
		this.attachCursor = -1;
	}

	private isOnline(): boolean {
		return this.deps.isOnline ? this.deps.isOnline() : true;
	}

	private schedule(delay?: number, message = ''): void {
		if (this.disposed || !this.sessionId || this.retryTimer) return;
		const wait = delay ?? backoffDelay(this.attempt, this.deps.random);
		this.attempt++;
		const online = this.isOnline();
		this.setStatus(online ? 'reconnecting' : 'offline', online ? message : OFFLINE_MESSAGE);
		this.retryLater(wait);
	}

	/** Runs `connect` after `wait` without touching the status; a retry that comes due while hidden/offline parks. */
	private retryLater(wait: number): void {
		if (this.disposed || !this.sessionId || this.retryTimer) return;
		this.retryTimer = window.setTimeout(() => {
			this.retryTimer = 0;
			if (this.deps.isHidden?.() || !this.isOnline()) {
				this.parked = true;
				if (this.status === 'reconnecting' && !this.isOnline()) this.setStatus('offline', OFFLINE_MESSAGE);
				return;
			}
			void this.connect();
		}, wait);
	}

	private async connect(): Promise<void> {
		if (this.disposed || !this.sessionId || this.pending || this.socket || this.fatal) return;
		this.clearRetry();
		this.parked = false;
		const generation = ++this.generation;
		const id = this.sessionId;
		this.pending = true;
		// A quiet busy retry keeps the busy notice (and its take-over button) instead of flickering to "Connecting".
		if (this.status !== 'reconnecting' && this.status !== 'offline' && this.status !== 'busy') this.setStatus('connecting');
		let ticket = '';
		try {
			ticket = (await this.deps.ticket(id, this.takeoverNext ? 'takeover' : 'connect')).ticket;
		} catch (error) {
			if (generation !== this.generation) return;
			this.pending = false;
			this.ticketFailed(error);
			return;
		}
		if (generation !== this.generation || this.disposed) return;
		this.pending = false;
		let socket: WebSocket;
		try {
			socket = this.deps.createSocket([PROTOCOL, `ticket.${ticket}`]);
		} catch (error) {
			this.schedule(undefined, messageOf(error, 'The terminal socket could not be opened.'));
			return;
		}
		socket.binaryType = 'arraybuffer';
		this.socket = socket;
		this.attached = false;
		this.attachCursor = -1;
		this.lastSize = '';
		this.handshakeTimer = window.setTimeout(() => this.drop(socket, 'The terminal did not attach in time.'), HANDSHAKE_TIMEOUT_MS);
		socket.onmessage = (event) => this.message(socket, event);
		socket.onerror = () => undefined;
		socket.onclose = (event) => this.drop(socket, '', event.code);
	}

	private ticketFailed(error: unknown): void {
		const status = statusOf(error);
		if (status === 401) {
			this.fatal = true;
			this.setStatus('auth', AUTH_MESSAGE);
		} else if (status === 403) {
			this.fatal = true;
			this.setStatus('error', messageOf(error, 'This page is not allowed to open the terminal.'));
		} else if (status === 404) {
			this.setStatus('ended', 'This terminal session has ended.');
		} else if (status === 409) {
			// Offer the take-over at once, and keep retrying quietly in case the other tab lets go (or its lease expires).
			this.busyAttempts++;
			this.setStatus('busy', BUSY_MESSAGE);
			if (this.busyAttempts < MAX_BUSY_ATTEMPTS) this.retryLater(BUSY_RETRY_MS);
		} else this.schedule(undefined, messageOf(error, 'Terminal authorization failed.'));
	}

	private message(socket: WebSocket, event: MessageEvent): void {
		if (socket !== this.socket) return;
		this.keepalive?.touch(); // any frame (output, `state` on change or every 20 s, heartbeat reply) proves the socket is alive
		if (typeof event.data !== 'string') {
			const bytes = new Uint8Array(event.data as ArrayBuffer);
			const sequence = readFrameSequence(bytes);
			if (sequence === null) return;
			this.rendered.sequence = sequence;
			if (bytes.length > 8) this.events.onOutput(bytes.subarray(8), sequence);
			return;
		}
		let message: Record<string, unknown>;
		try {
			message = JSON.parse(event.data) as Record<string, unknown>;
		} catch {
			return;
		}
		const session = message.session && typeof message.session === 'object' ? (message.session as SessionSnapshot) : null;
		if (message.type === 'ready') {
			if (this.attachCursor >= 0) return; // exactly one attach per socket
			const cursor = this.forceFullReplay ? 0 : resolveAttachCursor(this.rendered.sequence, session?.sequence);
			if (cursor === 0 && this.rendered.sequence > 0) this.events.onReset();
			this.rendered.sequence = cursor;
			this.attachCursor = cursor;
			this.acked = cursor;
			this.processed = cursor;
			// `flow`: acknowledge drawn output; `renew`: the server asks before the auth lease ends. Older servers ignore both.
			socket.send(JSON.stringify({ type: 'attach', cursor, flow: true, renew: true }));
		} else if (message.type === 'attached') this.onAttached(socket, message, session);
		else if (message.type === 'state' && session) {
			this.events.onSession(session);
			this.acknowledge(this.processed, true); // safety net: settle any small remainder on each state message
		} else if (message.type === 'notice' || message.type === 'error') {
			// `reset`: the server skipped output this screen never received; it replays the newest part next.
			if (message.type === 'notice' && message.reset === true) this.events.onReset();
			this.events.onNotice(String(message.message || 'Terminal notice.'));
		} else if (message.type === 'authorized') this.keepalive?.authorized();
		else if (message.type === 'renew') this.keepalive?.renewNow();
	}

	private onAttached(socket: WebSocket, message: Record<string, unknown>, session: SessionSnapshot | null): void {
		window.clearTimeout(this.handshakeTimer);
		this.attached = true;
		// Only a server that confirms flow control accepts `ack` messages (an older one closes on unknown types).
		this.flow = message.flow === true;
		this.attempt = 0;
		this.busyAttempts = 0;
		this.handshakeFailures = 0;
		this.forceFullReplay = false;
		this.takeoverNext = false;
		if (typeof message.sequence === 'number' && Number.isSafeInteger(message.sequence)) this.rendered.sequence = message.sequence;
		this.keepalive = new Keepalive(socket, {
			sessionId: this.sessionId,
			ticket: this.deps.ticket,
			onDead: (text) => this.drop(socket, text),
			onAuthExpired: () => {
				this.fatal = true;
				this.drop(socket, '');
			},
		});
		this.keepalive.start();
		this.setStatus('connected');
		if (session) this.events.onSession(session);
		if (this.size) this.resize(this.size.cols, this.size.rows, true);
		const queued = this.queue;
		this.clearQueue();
		for (const data of queued) this.send(data);
	}

	private drop(socket: WebSocket, message: string, code?: number): void {
		if (socket !== this.socket) return;
		if (code === TAKEN_OVER_CODE) {
			// Another tab took this shell over. Reconnecting would take it back and start a fight; wait for the user.
			this.neutralize(socket);
			this.attachCursor = -1;
			this.fatal = true;
			this.clearQueue();
			this.setStatus('taken', TAKEN_OVER_MESSAGE);
			return;
		}
		if (!this.attached) {
			// Closed after an attach with a cursor but before `attached`: the server rejected the cursor
			// ("Invalid cursor", 1002). Fall back to a full replay; cursor 0 is always valid, so this happens once.
			if (this.attachCursor > 0) this.forceFullReplay = true;
			this.handshakeFailures++;
		}
		this.neutralize(socket);
		this.attachCursor = -1;
		if (this.disposed || !this.sessionId) return;
		if (this.fatal) {
			this.setStatus('auth', AUTH_MESSAGE);
			return;
		}
		if (this.handshakeFailures >= MAX_HANDSHAKE_FAILURES) {
			this.setStatus('error', 'The terminal connection keeps failing before it attaches.');
			return;
		}
		// 1008 = auth lease expired: a fresh ticket fixes it, so reconnect right away.
		this.schedule(code === 1008 ? 0 : undefined, message || closeMessage(code));
	}
}
