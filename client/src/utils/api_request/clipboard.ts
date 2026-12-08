import { apiRequest } from './utils';

export type ClipboardState = { id: number | null; text: string; updated: string | null };
export type ClipboardHistoryItem = { id: number; preview: string; truncated: boolean; size: number; lines: number; created: string | null };
export type ClipboardHistory = { items: ClipboardHistoryItem[]; maxBytes: number; maxItems: number };
export type ClipboardEntry = { id: number; text: string; size: number; created: string | null };

/** Server limit (`MAX_CLIPBOARD_BYTES` in app_db.py): 10 MiB of UTF-8 text. */
export const CLIPBOARD_MAX_BYTES = 10 * 1024 * 1024;

export const clipboardApi = {
	get: () => apiRequest<ClipboardState>('/api/clipboard'),
	set: (text: string) => apiRequest<ClipboardState>('/api/clipboard', { method: 'PUT', data: { text } }),
	history: () => apiRequest<ClipboardHistory>('/api/clipboard/history'),
	entry: (id: number) => apiRequest<ClipboardEntry>(`/api/clipboard/history/${id}`),
	remove: (id: number) => apiRequest<{ deleted: number }>(`/api/clipboard/history/${id}`, { method: 'DELETE' }),
	clear: () => apiRequest<{ deleted: number }>('/api/clipboard/history', { method: 'DELETE' }),
};
