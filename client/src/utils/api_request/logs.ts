import { apiRequest } from './utils';
export const logsApi = { list: (limit = 300) => apiRequest<{ lines?: string[]; logs?: unknown[] }>(`/api/logs?limit=${limit}`) };
