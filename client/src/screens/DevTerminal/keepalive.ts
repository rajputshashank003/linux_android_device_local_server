import type { TicketPurpose } from '../../utils/api_request/terminal';

export const HEARTBEAT_INTERVAL_MS = 15000;
export const HEARTBEAT_TIMEOUT_MS = 55000;
export const PROBE_TIMEOUT_MS = 6000;
/**
 * The server's AUTH_LEASE is 360 s; renew after a third of it. Renewal is also checked against the clock on every
 * heartbeat and on resume, because Android pauses page timers in the background and a single long timer can be
 * missed; the server additionally asks for a renewal (`renew`) 90 s before the lease ends.
 */
export const REAUTH_INTERVAL_MS = 120000;
export const REAUTH_RETRY_MS = 12000;

const SOCKET_OPEN = 1;

type ApiError = Error & { status?: number };
export const statusOf = (error: unknown): number | undefined => (error as ApiError | undefined)?.status;

export type KeepaliveOptions = {
	sessionId: string;
	ticket: (sessionId: string, purpose: TicketPurpose) => Promise<{ ticket: string }>;
	/** The socket looks dead: drop it and reconnect. */
	onDead: (message: string) => void;
	/** Administrator sign-in expired while renewing. */
	onAuthExpired: () => void;
};

/**
 * Heartbeats, stale-socket probes and auth-lease renewal for one attached socket (legacy `sendHeartbeat` /
 * `renewAuth`). Every timer is owned here and cleared by `stop()`, so a replaced socket never fires late.
 */
export class Keepalive {
	private readonly socket: WebSocket;
	private readonly options: KeepaliveOptions;
	private lastAck = Date.now();
	private lastRenewed = Date.now();
	private renewing = false;
	private stopped = false;
	private heartbeatTimer = 0;
	private authTimer = 0;
	private probeTimer = 0;

	constructor(socket: WebSocket, options: KeepaliveOptions) {
		this.socket = socket;
		this.options = options;
	}

	start(): void {
		this.lastAck = Date.now();
		this.lastRenewed = Date.now();
		this.heartbeatTimer = window.setTimeout(() => this.heartbeat(), HEARTBEAT_INTERVAL_MS);
		this.scheduleRenew(REAUTH_INTERVAL_MS);
	}

	/** Any frame from the server proves the socket is alive. */
	touch(): void {
		this.lastAck = Date.now();
	}

	/** The server accepted a `reauth` ticket. */
	authorized(): void {
		this.lastRenewed = Date.now();
		this.scheduleRenew(REAUTH_INTERVAL_MS);
	}

	/** The server asked for a renewal (its lease ends soon): renew now unless one is already in flight. */
	renewNow(): void {
		if (!this.stopped && !this.renewing) void this.renew();
	}

	/** Renews when the interval has passed by the clock, even if the timer for it was delayed or never ran. */
	private renewIfDue(): void {
		if (Date.now() - this.lastRenewed >= REAUTH_INTERVAL_MS) this.renewNow();
	}

	stop(): void {
		this.stopped = true;
		window.clearTimeout(this.heartbeatTimer);
		window.clearTimeout(this.authTimer);
		window.clearTimeout(this.probeTimer);
	}

	/** After a background period or a network change the socket may be silently dead: ping and wait briefly. */
	probe(): void {
		if (this.stopped) return;
		this.renewIfDue();
		const sentAt = Date.now();
		if (!this.sendHeartbeat(sentAt)) {
			this.options.onDead('');
			return;
		}
		window.clearTimeout(this.probeTimer);
		this.probeTimer = window.setTimeout(() => {
			if (!this.stopped && this.lastAck < sentAt) this.options.onDead('The connection went stale. Reconnecting…');
		}, PROBE_TIMEOUT_MS);
	}

	private sendHeartbeat(at: number): boolean {
		if (this.socket.readyState !== SOCKET_OPEN) return false;
		try {
			this.socket.send(JSON.stringify({ type: 'heartbeat', at }));
			return true;
		} catch {
			return false;
		}
	}

	private heartbeat(): void {
		if (this.stopped) return;
		if (Date.now() - this.lastAck > HEARTBEAT_TIMEOUT_MS) {
			this.options.onDead('The connection went quiet. Your shell keeps running; reconnecting…');
			return;
		}
		this.sendHeartbeat(Date.now());
		this.renewIfDue();
		this.heartbeatTimer = window.setTimeout(() => this.heartbeat(), HEARTBEAT_INTERVAL_MS);
	}

	private scheduleRenew(delay: number): void {
		window.clearTimeout(this.authTimer);
		if (!this.stopped) this.authTimer = window.setTimeout(() => this.renewNow(), delay);
	}

	private async renew(): Promise<void> {
		if (this.stopped) return;
		window.clearTimeout(this.authTimer);
		this.renewing = true;
		try {
			const { ticket } = await this.options.ticket(this.options.sessionId, 'reauth');
			if (!this.stopped && this.socket.readyState === SOCKET_OPEN) {
				this.socket.send(JSON.stringify({ type: 'reauth', ticket }));
				// The server extends the lease when it reads this; `authorized` only confirms it.
				this.lastRenewed = Date.now();
			}
			this.scheduleRenew(REAUTH_INTERVAL_MS);
		} catch (error) {
			if (this.stopped) return;
			if (statusOf(error) === 401) {
				this.options.onAuthExpired();
				return;
			}
			// Transient failure: the lease still has minutes left, so retry soon (legacy: 12 s).
			this.scheduleRenew(REAUTH_RETRY_MS);
		} finally {
			this.renewing = false;
		}
	}
}
