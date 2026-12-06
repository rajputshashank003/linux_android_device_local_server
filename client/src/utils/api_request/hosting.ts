import { apiRequest } from './utils';
export type Deployment = {
	id: string;
	name?: string;
	status?: string;
	health?: string;
	public?: boolean;
	publicUrl?: string;
	[key: string]: unknown;
};
export const hostingApi = {
	status: () => apiRequest<Record<string, unknown>>('/api/hosting/status'),
	list: () => apiRequest<{ apps: Deployment[] }>('/api/hosting/apps'),
	detail: (id: string) => apiRequest<Deployment>(`/api/hosting/apps/${encodeURIComponent(id)}`),
	logs: (id: string) => apiRequest<Record<string, unknown>>(`/api/hosting/apps/${encodeURIComponent(id)}/logs`),
	create: (data: Record<string, unknown>) => apiRequest<Deployment>('/api/hosting/apps', { method: 'POST', data }),
	source: (data: Record<string, unknown>) => apiRequest<Deployment>('/api/hosting/source', { method: 'POST', data }),
	action: (id: string, action: string, extra: Record<string, unknown> = {}) =>
		apiRequest(`/api/hosting/apps/${encodeURIComponent(id)}`, { method: 'POST', data: { action, ...extra } }),
};
