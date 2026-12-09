import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ClipboardItem } from '../../../utils/api_request/clipboard';
import useClipboardLibrary, { LIBRARY_PAGE, SEARCH_DELAY_MS } from './useClipboardLibrary';

const api = vi.hoisted(() => ({
	history: vi.fn(),
	entry: vi.fn(),
	update: vi.fn(),
	bulk: vi.fn(),
	remove: vi.fn(),
	clear: vi.fn(),
	createFolder: vi.fn(),
	renameFolder: vi.fn(),
	deleteFolder: vi.fn(),
}));
vi.mock('../../../utils/api_request/clipboard', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../../utils/api_request/clipboard')>()),
	clipboardApi: api,
}));

const item = (id: number, extra: Partial<ClipboardItem> = {}): ClipboardItem => ({
	id,
	title: '',
	autoTitle: `entry ${id}`,
	preview: `entry ${id}`,
	previewStart: 0,
	truncated: false,
	size: 7,
	lines: 1,
	created: `2026-12-08T10:0${id}:00+0530`,
	updated: null,
	pinned: false,
	pinnedAt: null,
	folderId: null,
	folderName: null,
	...extra,
});
const listing = (items: ClipboardItem[], extra = {}) => ({
	items,
	more: false,
	folders: [{ id: 9, name: 'Work', count: 0, created: null }],
	counts: { all: items.length, pinned: items.filter((entry) => entry.pinned).length, unfiled: items.length },
	current: items.length ? { id: items[0].id, created: items[0].created } : null,
	maxBytes: 10485760,
	maxItems: 100,
	...extra,
});

describe('useClipboardLibrary', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.useFakeTimers({ shouldAdvanceTime: true });
		api.history.mockResolvedValue(listing([item(2), item(1)]));
		api.update.mockResolvedValue({});
		api.bulk.mockResolvedValue({ updated: 1, missing: 0 });
		api.remove.mockResolvedValue({ deleted: 1 });
	});
	afterEach(() => vi.useRealTimers());

	it('requests the selected view, sort and folder', async () => {
		const { result } = renderHook(() => useClipboardLibrary());
		await waitFor(() => expect(result.current.items).toHaveLength(2));
		expect(api.history).toHaveBeenLastCalledWith({ q: '', view: 'all', folder: null, sort: 'newest', limit: LIBRARY_PAGE });
		act(() => result.current.setView('folder', 9));
		await waitFor(() => expect(api.history).toHaveBeenLastCalledWith(expect.objectContaining({ view: 'folder', folder: 9 })));
		act(() => result.current.setSort('oldest'));
		await waitFor(() => expect(api.history).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'oldest', folder: 9 })));
		act(() => result.current.setView('pinned'));
		await waitFor(() => expect(api.history).toHaveBeenLastCalledWith(expect.objectContaining({ view: 'pinned', folder: null })));
	});

	it('debounces search and clears it at once', async () => {
		const { result } = renderHook(() => useClipboardLibrary());
		await waitFor(() => expect(result.current.loaded).toBe(true));
		act(() => result.current.setSearch('he'));
		act(() => result.current.setSearch('hello'));
		expect(api.history).not.toHaveBeenCalledWith(expect.objectContaining({ q: 'hello' }));
		await act(async () => {
			await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS + 10);
		});
		await waitFor(() => expect(api.history).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'hello' })));
		expect(api.history).not.toHaveBeenCalledWith(expect.objectContaining({ q: 'he' }));
		act(() => result.current.clearSearch());
		expect(result.current.search).toBe('');
		await waitFor(() => expect(api.history).toHaveBeenLastCalledWith(expect.objectContaining({ q: '' })));
	});

	it('pins optimistically and rolls back when the server refuses', async () => {
		const { result } = renderHook(() => useClipboardLibrary());
		await waitFor(() => expect(result.current.items).toHaveLength(2));
		let resolveUpdate: (value: unknown) => void = () => undefined;
		let rejectUpdate: (cause: unknown) => void = () => undefined;
		api.update.mockImplementationOnce(
			() =>
				new Promise((resolve, reject) => {
					resolveUpdate = resolve;
					rejectUpdate = reject;
				}),
		);
		let pending: Promise<boolean> = Promise.resolve(true);
		act(() => {
			pending = result.current.togglePin(result.current.items[1]);
		});
		expect(result.current.items[1].pinned).toBe(true);
		expect(result.current.busy.has(1)).toBe(true);
		expect(api.update).toHaveBeenCalledWith(1, { pinned: true });
		await act(async () => {
			rejectUpdate(new Error('offline'));
			await pending;
		});
		expect(result.current.items[1].pinned).toBe(false);
		expect(result.current.busy.has(1)).toBe(false);
		void resolveUpdate;
	});

	it('removes an entry from a folder view when it is moved out, then refetches', async () => {
		api.history.mockResolvedValue(listing([item(2, { folderId: 9, folderName: 'Work' })]));
		const { result } = renderHook(() => useClipboardLibrary());
		act(() => result.current.setView('folder', 9));
		await waitFor(() => expect(result.current.items).toHaveLength(1));
		const calls = api.history.mock.calls.length;
		api.history.mockResolvedValue(listing([]));
		await act(async () => {
			await result.current.move([2], null);
		});
		expect(api.update).toHaveBeenCalledWith(2, { folderId: null });
		expect(result.current.items).toHaveLength(0);
		expect(api.history.mock.calls.length).toBeGreaterThan(calls);
	});

	it('falls back to all history when the selected folder is gone (404)', async () => {
		const { result } = renderHook(() => useClipboardLibrary());
		await waitFor(() => expect(result.current.loaded).toBe(true));
		api.history.mockImplementation(async (params: { view?: string }) => {
			if (params.view === 'folder') throw Object.assign(new Error('Folder not found.'), { status: 404 });
			return listing([item(2), item(1)]);
		});
		act(() => result.current.setView('folder', 9));
		await waitFor(() => expect(result.current.view).toBe('all'));
		expect(result.current.folderId).toBeNull();
		expect(result.current.error).toBe('');
	});

	it('reports other load errors', async () => {
		api.history.mockRejectedValueOnce(Object.assign(new Error('Clipboard storage is unavailable'), { status: 503 }));
		const { result } = renderHook(() => useClipboardLibrary());
		await waitFor(() => expect(result.current.error).toBe('Clipboard storage is unavailable'));
	});

	it('selects, bulk pins and bulk deletes', async () => {
		const { result } = renderHook(() => useClipboardLibrary());
		await waitFor(() => expect(result.current.items).toHaveLength(2));
		act(() => result.current.setSelecting(true));
		act(() => result.current.toggleSelected(1));
		expect([...result.current.selected]).toEqual([1]);
		act(() => result.current.selectAll());
		expect(result.current.selected.size).toBe(2);
		await act(async () => {
			await result.current.pinMany([2, 1], true);
		});
		expect(api.bulk).toHaveBeenCalledWith([2, 1], 'pin', undefined);
		await act(async () => {
			await result.current.removeMany([2, 1]);
		});
		expect(api.bulk).toHaveBeenCalledWith([2, 1], 'delete', undefined);
		expect(result.current.selected.size).toBe(0);
		act(() => result.current.setSelecting(false));
		expect(result.current.selecting).toBe(false);
	});

	it('moves many entries with bulk requests of at most 500 ids', async () => {
		const ids = Array.from({ length: 501 }, (_, index) => index + 1);
		const { result } = renderHook(() => useClipboardLibrary());
		await waitFor(() => expect(result.current.loaded).toBe(true));
		await act(async () => {
			await result.current.move(ids, 9);
		});
		expect(api.bulk).toHaveBeenCalledTimes(2);
		expect(api.bulk.mock.calls[0][0]).toHaveLength(500);
		expect(api.bulk).toHaveBeenLastCalledWith([501], 'move', 9);
	});

	it('drops selected ids that are no longer listed', async () => {
		const { result } = renderHook(() => useClipboardLibrary());
		await waitFor(() => expect(result.current.items).toHaveLength(2));
		act(() => result.current.setSelecting(true));
		act(() => result.current.selectAll());
		api.history.mockResolvedValue(listing([item(2)]));
		await act(async () => {
			await result.current.refresh();
		});
		expect([...result.current.selected]).toEqual([2]);
	});

	it('leaves the folder view when that folder is deleted', async () => {
		api.deleteFolder.mockResolvedValue({ deleted: 1, released: 2 });
		const { result } = renderHook(() => useClipboardLibrary());
		act(() => result.current.setView('folder', 9));
		await waitFor(() => expect(result.current.loaded).toBe(true));
		await act(async () => {
			await result.current.deleteFolder({ id: 9, name: 'Work', count: 2, created: null });
		});
		expect(api.deleteFolder).toHaveBeenCalledWith(9);
		expect(result.current.view).toBe('all');
	});

	it('restores the full text of an entry through onRestore', async () => {
		api.entry.mockResolvedValue({ id: 1, text: 'full text', size: 9, created: null });
		const onRestore = vi.fn();
		const { result } = renderHook(() => useClipboardLibrary({ onRestore }));
		await waitFor(() => expect(result.current.items).toHaveLength(2));
		await act(async () => {
			await result.current.restore(result.current.items[1]);
		});
		expect(api.entry).toHaveBeenCalledWith(1);
		expect(onRestore).toHaveBeenCalledWith('full text');
	});
});
