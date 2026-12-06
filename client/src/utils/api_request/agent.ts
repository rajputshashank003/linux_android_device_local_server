import { apiRequest } from './utils';
export const agentApi = {
	status: () => apiRequest<Record<string, unknown>>('/api/agent/status'),
	files: () => apiRequest<{ items: Array<Record<string, unknown>> }>('/api/agent/files'),
	tags: (data: Record<string, unknown>) => apiRequest('/api/agent/tags', { method: 'PUT', data }),
	localChat: (data: Record<string, unknown>) => apiRequest<Record<string, unknown>>('/api/local-ai/chat', { method: 'POST', data }),
	ask: (data: Record<string, unknown>) => apiRequest<Record<string, unknown>>('/api/agent/ask', { method: 'POST', data }),
	localLogs: () => apiRequest<{ lines: string[] }>('/api/local-ai/logs'),
	localStatus: (model = '') =>
		apiRequest<Record<string, unknown>>(`/api/local-ai/status${model ? `?model=${encodeURIComponent(model)}` : ''}`),
	localAction: (action: string, data: Record<string, unknown> = {}) =>
		apiRequest<Record<string, unknown>>(`/api/local-ai/${action}`, { method: 'POST', data }),
	ragStatus: () => apiRequest<Record<string, unknown>>('/api/rag/status'),
	ragAction: (action: string, data: Record<string, unknown>) =>
		apiRequest<Record<string, unknown>>(`/api/rag/${action}`, { method: 'POST', data }),
};
