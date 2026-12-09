import { apiRequest } from './utils';

export type ClipboardState = { id: number | null; text: string; updated: string | null };
export type ClipboardView = 'all' | 'pinned' | 'unfiled' | 'folder';
export type ClipboardSort = 'newest' | 'oldest';
export type ClipboardMatch = { title: boolean; content: boolean; folder: boolean };
export type ClipboardItem = {
	id: number;
	/** Custom title, '' when none; show `title || autoTitle`. */
	title: string;
	autoTitle: string;
	preview: string;
	/** Character offset of the preview in the full text; > 0 when a search moved it to the first match. */
	previewStart: number;
	truncated: boolean;
	size: number;
	lines: number;
	created: string | null;
	updated: string | null;
	pinned: boolean;
	pinnedAt: string | null;
	folderId: number | null;
	folderName: string | null;
	match?: ClipboardMatch;
};
/** Kept for older callers; history entries are full library items now. */
export type ClipboardHistoryItem = ClipboardItem;
export type ClipboardFolder = { id: number; name: string; count: number; created: string | null };
export type ClipboardCounts = { all: number; pinned: number; unfiled: number };
export type ClipboardCurrent = { id: number; created: string | null };
export type ClipboardList = {
	items: ClipboardItem[];
	more: boolean;
	folders: ClipboardFolder[];
	counts: ClipboardCounts;
	/** The newest entry, which is what every device sees. Not necessarily `items[0]` (pins, sort, filters). */
	current: ClipboardCurrent | null;
	maxBytes: number;
	maxItems: number;
};
export type ClipboardHistory = ClipboardList;
export type ClipboardListParams = { q?: string; view?: ClipboardView; folder?: number | null; sort?: ClipboardSort; limit?: number };
export type ClipboardEntry = {
	id: number;
	text: string;
	size: number;
	created: string | null;
	updated?: string | null;
	title?: string;
	autoTitle?: string;
	pinned?: boolean;
	folderId?: number | null;
	folderName?: string | null;
};
export type ClipboardChanges = { title?: string; pinned?: boolean; folderId?: number | null };
export type ClipboardBulkAction = 'move' | 'pin' | 'unpin' | 'delete';

/** Server limits (app_db.py): 10 MiB of UTF-8 text, title and folder-name lengths, ids per bulk request. */
export const CLIPBOARD_MAX_BYTES = 10 * 1024 * 1024;
export const CLIPBOARD_MAX_TITLE = 120;
export const CLIPBOARD_MAX_FOLDER_NAME = 60;
export const CLIPBOARD_MAX_BULK = 500;

/** Query string for the history listing. Defaults (all, newest, no search) are left out. */
export function historyQuery(params: ClipboardListParams = {}): string {
	const query = new URLSearchParams();
	const q = params.q?.trim();
	if (q) query.set('q', q);
	if (params.view && params.view !== 'all') query.set('view', params.view);
	if (params.view === 'folder' && params.folder != null) query.set('folder', String(params.folder));
	if (params.sort && params.sort !== 'newest') query.set('sort', params.sort);
	if (params.limit) query.set('limit', String(params.limit));
	const text = query.toString();
	return text ? `?${text}` : '';
}

export const clipboardApi = {
	get: () => apiRequest<ClipboardState>('/api/clipboard'),
	set: (text: string) => apiRequest<ClipboardState>('/api/clipboard', { method: 'PUT', data: { text } }),
	history: (params?: ClipboardListParams) => apiRequest<ClipboardList>(`/api/clipboard/history${historyQuery(params)}`),
	entry: (id: number) => apiRequest<ClipboardEntry>(`/api/clipboard/history/${id}`),
	update: (id: number, changes: ClipboardChanges) =>
		apiRequest<ClipboardEntry>(`/api/clipboard/history/${id}`, { method: 'PUT', data: changes }),
	bulk: (ids: number[], action: ClipboardBulkAction, folderId?: number | null) =>
		apiRequest<{ updated: number; missing: number }>('/api/clipboard/history/bulk', {
			method: 'POST',
			data: action === 'move' ? { ids, action, folderId: folderId ?? null } : { ids, action },
		}),
	remove: (id: number) => apiRequest<{ deleted: number }>(`/api/clipboard/history/${id}`, { method: 'DELETE' }),
	/** Deletes only unsorted entries; pinned, filed and titled entries are kept. */
	clear: () => apiRequest<{ deleted: number; scope: string }>('/api/clipboard/history', { method: 'DELETE' }),
	folders: () => apiRequest<{ folders: ClipboardFolder[]; maxFolders: number }>('/api/clipboard/folders'),
	createFolder: (name: string) => apiRequest<ClipboardFolder>('/api/clipboard/folders', { method: 'POST', data: { name } }),
	renameFolder: (id: number, name: string) =>
		apiRequest<ClipboardFolder>(`/api/clipboard/folders/${id}`, { method: 'PUT', data: { name } }),
	/** Entries in the folder are kept and become unfiled. */
	deleteFolder: (id: number) => apiRequest<{ deleted: number; released: number }>(`/api/clipboard/folders/${id}`, { method: 'DELETE' }),
};
