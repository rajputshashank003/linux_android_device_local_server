import { apiRequest } from './utils';

/** One PTY session as returned by `Session.state()` in dev_terminal.py. */
export type TerminalSession = {
	id: string;
	state: string;
	cwd?: string | null;
	connected?: boolean;
	createdAt?: number;
	sequence?: number;
};

/** `TerminalManager.status()` in dev_terminal.py. */
export type TerminalStatus = {
	available: boolean;
	shell: string | null;
	activeSessions: number;
	maximumSessions: number;
	availableMemoryBytes: number | null;
	memoryPressure: boolean;
	/** True when shells run in the separate shell host and survive a server restart (pty_host.py). */
	persistentSessions?: boolean;
};

/** `takeover` moves control of a session from another tab of the same owner to this one (server closes the old socket with 4004). */
export type TicketPurpose = 'connect' | 'reauth' | 'takeover';

const REQUEST_TIMEOUT_MS = 15000;

export const terminalApi = {
	status: () => apiRequest<TerminalStatus>('/api/dev/status', { timeoutMs: REQUEST_TIMEOUT_MS }),
	sessions: () => apiRequest<{ sessions: TerminalSession[] }>('/api/dev/sessions', { timeoutMs: REQUEST_TIMEOUT_MS }),
	// The server rejects any body content on create; `{}` is the accepted empty payload.
	create: () => apiRequest<TerminalSession>('/api/dev/sessions', { method: 'POST', data: {}, timeoutMs: REQUEST_TIMEOUT_MS }),
	ticket: (sessionId: string, purpose: TicketPurpose = 'connect') =>
		apiRequest<{ ticket: string; expiresInSeconds?: number }>('/api/dev/tickets', {
			method: 'POST',
			data: { sessionId, purpose },
			timeoutMs: REQUEST_TIMEOUT_MS,
		}),
	terminate: (id: string) =>
		apiRequest<{ closed?: boolean }>(`/api/dev/sessions/${encodeURIComponent(id)}`, { method: 'DELETE', timeoutMs: REQUEST_TIMEOUT_MS }),
};
