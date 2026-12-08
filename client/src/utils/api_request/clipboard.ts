import { apiRequest } from './utils';

export type ClipboardState = { text: string; updated: string | null };

/** Server limit (`MAX_CLIPBOARD_BYTES` in server.py). */
export const CLIPBOARD_MAX_BYTES = 32768;

export const clipboardApi = {
	get: () => apiRequest<ClipboardState>('/api/clipboard'),
	set: (text: string) => apiRequest<ClipboardState>('/api/clipboard', { method: 'PUT', data: { text } }),
};
