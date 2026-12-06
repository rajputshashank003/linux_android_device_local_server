import { apiRequest } from './utils';
export const agentApi = {
	status: () => apiRequest<Record<string, unknown>>('/api/agent/status'),
	files: () => apiRequest<{ items: Array<Record<string, unknown>> }>('/api/agent/files'),
	ask: (data: Record<string, unknown>) => apiRequest<Record<string, unknown>>('/api/agent/ask', { method: 'POST', data }),
	localStatus: (model = '') =>
		apiRequest<Record<string, unknown>>(`/api/local-ai/status${model ? `?model=${encodeURIComponent(model)}` : ''}`),
	localAction: (action: string, data: Record<string, unknown> = {}) =>
		apiRequest<Record<string, unknown>>(`/api/local-ai/${action}`, { method: 'POST', data }),
	ragStatus: () => apiRequest<Record<string, unknown>>('/api/rag/status'),
	ragAction: (action: string, data: Record<string, unknown>) =>
		apiRequest<Record<string, unknown>>(`/api/rag/${action}`, { method: 'POST', data }),
};
