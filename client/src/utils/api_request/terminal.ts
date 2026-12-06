import { apiRequest } from './utils';
export type TerminalSession = { id: string; state: string; cwd?: string; connected?: boolean };
export const terminalApi = {
	status: () => apiRequest<Record<string, unknown>>('/api/dev/status'),
	sessions: () => apiRequest<{ sessions: TerminalSession[] }>('/api/dev/sessions'),
	create: () => apiRequest<TerminalSession>('/api/dev/sessions', { method: 'POST', data: {} }),
	ticket: (sessionId: string, purpose = 'connect') =>
		apiRequest<{ ticket: string }>('/api/dev/tickets', { method: 'POST', data: { sessionId, purpose } }),
	terminate: (id: string) => apiRequest(`/api/dev/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
