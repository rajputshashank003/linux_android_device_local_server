import { apiRequest } from './utils';
export type ClipboardState = { text: string; updated: string | null };
export const clipboardApi = {
	get: () => apiRequest<ClipboardState>('/api/clipboard'),
	set: (text: string) => apiRequest<ClipboardState>('/api/clipboard', { method: 'PUT', data: { text } }),
};
