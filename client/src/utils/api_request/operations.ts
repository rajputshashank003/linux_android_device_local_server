import { apiRequest } from './utils';

export type DirectHostingStatus = {
	configuredHostname?: string | null;
	classification?: string;
	checkedAt?: string;
	localServer?: { url?: string; httpStatus?: number | null; responding?: boolean; authenticationChallenge?: boolean };
	caddyInstalled?: boolean;
	directProxyRunning?: boolean;
	directProxyPid?: number | null;
	goDaddyDnsUpdaterRunning?: boolean;
	dnsUpdater?: { provider?: string; enabled?: boolean; credentialsStored?: boolean; lastUpdate?: unknown; lastError?: unknown };
	localIPv4?: string | null;
	outboundPublicIPv4?: string | null;
	outboundIPv6Available?: boolean;
	deviceGlobalIPv6?: string[];
	authoritativeNameservers?: string[];
	godaddyAuthoritative?: boolean;
	dnsHostname?: string | null;
	dnsRecords?: Record<string, string[]>;
	dnsMatchesObservedPublicAddress?: boolean;
	portAvailability?: Record<string, boolean>;
	httpsVerified?: boolean;
	inboundInternetReachability?: string;
	cgnat?: string;
	evidenceLimitations?: string[];
	[key: string]: unknown;
};
export type DirectHostingLogs = { proxy?: string[]; dns?: string[] };
export type DirectHostingResult = { message?: string; [key: string]: unknown };
export type DirectHostingAction = 'diagnose' | 'configure' | 'start' | 'stop' | 'restart' | 'dns-update' | 'dns-start' | 'dns-stop';

/** Typed Direct Hosting endpoints (server.py POST dispatch: start/restart require `confirmHostname`). */
export const directHostingApi = {
	status: () => apiRequest<DirectHostingStatus>('/api/direct-hosting/status'),
	logs: () => apiRequest<DirectHostingLogs>('/api/direct-hosting/logs'),
	diagnose: () => apiRequest<DirectHostingStatus>('/api/direct-hosting/diagnose', { method: 'POST', data: {} }),
	configure: (hostname: string) => apiRequest<DirectHostingResult>('/api/direct-hosting/configure', { method: 'POST', data: { hostname } }),
	start: (confirmHostname: string) =>
		apiRequest<DirectHostingResult>('/api/direct-hosting/start', { method: 'POST', data: { confirmHostname } }),
	restart: (confirmHostname: string) =>
		apiRequest<DirectHostingResult>('/api/direct-hosting/restart', { method: 'POST', data: { confirmHostname } }),
	stop: () => apiRequest<DirectHostingResult>('/api/direct-hosting/stop', { method: 'POST', data: {} }),
	dnsUpdate: () => apiRequest<DirectHostingResult>('/api/direct-hosting/dns-update', { method: 'POST', data: {} }),
	dnsStart: () => apiRequest<DirectHostingResult>('/api/direct-hosting/dns-start', { method: 'POST', data: {} }),
	dnsStop: () => apiRequest<DirectHostingResult>('/api/direct-hosting/dns-stop', { method: 'POST', data: {} }),
};

export const operationsApi = {
	directStatus: () => apiRequest<Record<string, unknown>>('/api/direct-hosting/status'),
	directLogs: () => apiRequest<Record<string, unknown>>('/api/direct-hosting/logs'),
	directAction: (action: string, data: Record<string, unknown> = {}) =>
		apiRequest<Record<string, unknown>>(`/api/direct-hosting/${action}`, { method: 'POST', data }),
	conversations: (owner: string) =>
		apiRequest<{ conversations: Array<Record<string, unknown>> }>(`/api/conversations?owner=${encodeURIComponent(owner)}`),
	conversation: (owner: string, id: string) =>
		apiRequest<Record<string, unknown>>(`/api/conversations/${encodeURIComponent(id)}?owner=${encodeURIComponent(owner)}`),
	createConversation: (data: Record<string, unknown>) =>
		apiRequest<Record<string, unknown>>('/api/conversations', { method: 'POST', data }),
	renameConversation: (data: Record<string, unknown>) => apiRequest('/api/conversations/rename', { method: 'POST', data }),
	deleteConversation: (data: Record<string, unknown>) => apiRequest('/api/conversations/delete', { method: 'POST', data }),
	agenticAsk: (data: Record<string, unknown>) => apiRequest<Record<string, unknown>>('/api/agentic/ask', { method: 'POST', data }),
	activity: (owner: string, conversationId: string, requestId: string, after: number) =>
		apiRequest<{ events: Array<Record<string, unknown>>; cursor: number }>(
			`/api/agentic/activity?owner=${encodeURIComponent(owner)}&conversationId=${encodeURIComponent(conversationId)}&requestId=${encodeURIComponent(requestId)}&after=${after}&limit=512`,
		),
};
