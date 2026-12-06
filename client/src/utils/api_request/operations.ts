import { apiRequest } from './utils';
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
