import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clipboardApi, historyQuery } from './clipboard';

function json(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('historyQuery', () => {
	it('leaves out defaults', () => {
		expect(historyQuery()).toBe('');
		expect(historyQuery({ view: 'all', sort: 'newest', q: '   ' })).toBe('');
	});

	it('encodes search, view, folder, sort and limit', () => {
		expect(historyQuery({ q: ' a&b ü ', view: 'folder', folder: 7, sort: 'oldest', limit: 50 })).toBe(
			'?q=a%26b+%C3%BC&view=folder&folder=7&sort=oldest&limit=50',
		);
	});

	it('sends a folder id only for the folder view', () => {
		expect(historyQuery({ view: 'pinned', folder: 3 })).toBe('?view=pinned');
		expect(historyQuery({ view: 'unfiled' })).toBe('?view=unfiled');
	});
});

describe('clipboardApi', () => {
	let fetchMock: ReturnType<typeof vi.fn>;
	beforeEach(() => {
		fetchMock = vi.fn().mockImplementation(async () => json({ ok: true }));
		vi.stubGlobal('fetch', fetchMock);
	});
	afterEach(() => vi.unstubAllGlobals());

	const call = (index = 0) => {
		const [url, init] = fetchMock.mock.calls[index] as [string, RequestInit];
		return { url, method: init.method, body: init.body ? JSON.parse(String(init.body)) : undefined };
	};

	it('lists history with query parameters', async () => {
		await clipboardApi.history({ q: 'hello', view: 'pinned' });
		expect(call()).toEqual({ url: '/api/clipboard/history?q=hello&view=pinned', method: 'GET', body: undefined });
	});

	it('updates title, pin and folder of one entry', async () => {
		await clipboardApi.update(4, { title: 'Notes', pinned: true, folderId: null });
		expect(call()).toEqual({ url: '/api/clipboard/history/4', method: 'PUT', body: { title: 'Notes', pinned: true, folderId: null } });
	});

	it('sends bulk actions, with folderId only for move', async () => {
		await clipboardApi.bulk([1, 2], 'move', 9);
		await clipboardApi.bulk([1, 2], 'move');
		await clipboardApi.bulk([3], 'pin');
		expect(call(0)).toEqual({ url: '/api/clipboard/history/bulk', method: 'POST', body: { ids: [1, 2], action: 'move', folderId: 9 } });
		expect(call(1).body).toEqual({ ids: [1, 2], action: 'move', folderId: null });
		expect(call(2).body).toEqual({ ids: [3], action: 'pin' });
	});

	it('clears only unsorted entries (no scope=all)', async () => {
		await clipboardApi.clear();
		expect(call()).toEqual({ url: '/api/clipboard/history', method: 'DELETE', body: undefined });
	});

	it('creates, renames and deletes folders', async () => {
		await clipboardApi.createFolder('Work');
		await clipboardApi.renameFolder(2, 'Home');
		await clipboardApi.deleteFolder(2);
		expect(call(0)).toEqual({ url: '/api/clipboard/folders', method: 'POST', body: { name: 'Work' } });
		expect(call(1)).toEqual({ url: '/api/clipboard/folders/2', method: 'PUT', body: { name: 'Home' } });
		expect(call(2)).toEqual({ url: '/api/clipboard/folders/2', method: 'DELETE', body: undefined });
	});

	it('surfaces the server error message and status', async () => {
		fetchMock.mockResolvedValueOnce(json({ error: 'A folder with that name already exists.' }, 409));
		await expect(clipboardApi.createFolder('Work')).rejects.toMatchObject({
			message: 'A folder with that name already exists.',
			status: 409,
		});
	});
});
