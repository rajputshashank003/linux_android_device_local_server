import type { TicketPurpose } from '../../utils/api_request/terminal';

/** Types and limits for the dev_terminal.py PTY WebSocket protocol, shared by the connection and its tests. */

export type ConnectionStatus =
	'idle' | 'connecting' | 'connected' | 'reconnecting' | 'offline' | 'busy' | 'taken' | 'ended' | 'auth' | 'error';

export type SessionSnapshot = { id?: string; cwd?: string | null; sequence?: number; state?: string; connected?: boolean };

export type ConnectionEvents = {
	onStatus: (status: ConnectionStatus, message: string) => void;
	/** Output bytes and the stream sequence at their end (pass it to `acknowledge` once xterm has processed them). */
	onOutput: (data: Uint8Array, sequence: number) => void;
	/** The terminal must be cleared because a full replay follows. */
	onReset: () => void;
	onSession: (session: SessionSnapshot) => void;
	onNotice: (message: string) => void;
};

export type ConnectionDeps = {
	ticket: (sessionId: string, purpose: TicketPurpose) => Promise<{ ticket: string }>;
	createSocket: (protocols: string[]) => WebSocket;
	isOnline?: () => boolean;
	/** The page is in the background: scheduled reconnects wait for `resume()` instead of churning. */
	isHidden?: () => boolean;
	random?: () => number;
};

export const PROTOCOL = 'myforever-dev-v1';
export const HANDSHAKE_TIMEOUT_MS = 20000;
export const BUSY_RETRY_MS = 5000;
/** 12 × 5 s covers the server's 45 s CONTROLLER_LEASE, so an abandoned tab's lease expires before we give up. */
export const MAX_BUSY_ATTEMPTS = 12;
export const MAX_HANDSHAKE_FAILURES = 8;
/** Keystrokes typed during a short reconnect are kept (in order) and sent once the shell is attached again. */
export const MAX_QUEUED_INPUT_BYTES = 1024 * 1024;

/** dev_terminal.TAKEN_OVER_CODE: another tab of the same owner took this session over. Never auto-reconnect on it. */
export const TAKEN_OVER_CODE = 4004;

/** Acknowledge drawn output in steps of at least this many bytes (the server pauses at 256 KiB unacknowledged). */
export const ACK_MIN_BYTES = 16 * 1024;

/** Why a socket ended, for the reconnect notice (dev_terminal.py close codes; 1006 = dropped without a close). */
export const closeMessage = (code: number | undefined): string => {
	if (code === 1008) return 'Refreshing the sign-in for this connection. Your shell keeps running; reconnecting…';
	if (code === 4002) return 'The connection went quiet. Your shell keeps running; reconnecting…';
	if (code === 1002) return 'The connection was interrupted. Your shell keeps running; reconnecting…';
	if (code === 1006) return 'The network connection dropped. Your shell keeps running; reconnecting…';
	return 'Connection interrupted. Your shell keeps running; reconnecting…';
};

export const SOCKET_OPEN = 1;
const SOCKET_CLOSING = 2;
export const AUTH_MESSAGE = 'Administrator sign-in expired. Reload the page to sign in again.';
export const OFFLINE_MESSAGE = 'Waiting for the network…';
export const BUSY_MESSAGE = 'This shell is open in another tab. Take it over here, or wait for that tab to let go.';
export const TAKEN_OVER_MESSAGE = 'This shell was opened in another tab.';

export const messageOf = (error: unknown, fallback: string): string => (error instanceof Error && error.message ? error.message : fallback);

/** Removes every handler, then closes: a replaced socket can never change state through a late event. */
export const silenceSocket = (socket: WebSocket): void => {
	socket.onopen = null;
	socket.onmessage = null;
	socket.onerror = null;
	socket.onclose = null;
	if (socket.readyState >= SOCKET_CLOSING) return;
	try {
		socket.close(1000, 'client replaced connection');
	} catch {
		/* already closing */
	}
};
