import { apiRequest } from './utils';
export const healthApi = {
	live: () => apiRequest<Record<string, unknown>>('/api/health/live'),
	ready: () => apiRequest<Record<string, unknown>>('/api/health/ready'),
	snapshot: () => apiRequest<Record<string, unknown>>('/api/health'),
	memory: () => apiRequest<Record<string, unknown>>('/api/agentic/metrics/memory'),
};
