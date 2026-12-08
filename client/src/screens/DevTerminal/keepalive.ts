import type { TicketPurpose } from '../../utils/api_request/terminal';

export const HEARTBEAT_INTERVAL_MS = 15000;
export const HEARTBEAT_TIMEOUT_MS = 55000;
export const PROBE_TIMEOUT_MS = 6000;
/** The server's AUTH_LEASE is 360 s; renew at half of it (legacy `renewAuth`). */
export const REAUTH_INTERVAL_MS = 180000;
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
		this.heartbeatTimer = window.setTimeout(() => this.heartbeat(), HEARTBEAT_INTERVAL_MS);
		this.scheduleRenew(REAUTH_INTERVAL_MS);
	}

	/** Any frame from the server proves the socket is alive. */
	touch(): void {
		this.lastAck = Date.now();
	}

	/** The server accepted a `reauth` ticket. */
	authorized(): void {
		this.scheduleRenew(REAUTH_INTERVAL_MS);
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
			this.options.onDead('The terminal stopped responding. Reconnecting…');
			return;
		}
		this.sendHeartbeat(Date.now());
		this.heartbeatTimer = window.setTimeout(() => this.heartbeat(), HEARTBEAT_INTERVAL_MS);
	}

	private scheduleRenew(delay: number): void {
		window.clearTimeout(this.authTimer);
		if (!this.stopped) this.authTimer = window.setTimeout(() => void this.renew(), delay);
	}

	private async renew(): Promise<void> {
		if (this.stopped) return;
		try {
			const { ticket } = await this.options.ticket(this.options.sessionId, 'reauth');
			if (!this.stopped && this.socket.readyState === SOCKET_OPEN) this.socket.send(JSON.stringify({ type: 'reauth', ticket }));
		} catch (error) {
			if (this.stopped) return;
			if (statusOf(error) === 401) {
				this.options.onAuthExpired();
				return;
			}
			// Transient failure: the lease still has minutes left, so retry soon (legacy: 12 s).
			this.scheduleRenew(REAUTH_RETRY_MS);
		}
	}
}
