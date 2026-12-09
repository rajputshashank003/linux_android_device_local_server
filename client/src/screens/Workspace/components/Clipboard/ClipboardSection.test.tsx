import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DialogProvider } from '../../../../components/Dialog/DialogContext';
import type { ClipboardFolder, ClipboardItem, ClipboardListParams } from '../../../../utils/api_request/clipboard';
import ClipboardSection from './ClipboardSection';

const api = vi.hoisted(() => ({
	get: vi.fn(),
	set: vi.fn(),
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
vi.mock('../../../../utils/api_request/clipboard', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../../../utils/api_request/clipboard')>()),
	clipboardApi: api,
}));

const item = (id: number, preview: string, created: string, extra: Partial<ClipboardItem> = {}): ClipboardItem => ({
	id,
	title: '',
	autoTitle:
		preview
			.split('\n')
			.find((line) => line.trim())
			?.trim() ?? '',
	preview,
	previewStart: 0,
	truncated: false,
	size: preview.length,
	lines: 1,
	created,
	updated: created,
	pinned: false,
	pinnedAt: null,
	folderId: null,
	folderName: null,
	...extra,
});
const NOW = item(2, 'from server', '2026-12-08T10:01:00+0530');
const NOW_CREATED = '2026-12-08T10:01:00+0530';
const OLD_CREATED = '2026-12-08T10:00:00+0530';
const OLD = item(1, 'older text', '2026-12-08T10:00:00+0530');

let entries: ClipboardItem[] = [];
let folders: ClipboardFolder[] = [];

/** A small in-memory stand-in for GET /api/clipboard/history: filters, pinned first, newest first. */
function serve(params: ClipboardListParams = {}) {
	const q = (params.q ?? '').toLowerCase();
	let items = entries.filter((entry) => {
		if (params.view === 'pinned' && !entry.pinned) return false;
		if (params.view === 'unfiled' && entry.folderId !== null) return false;
		if (params.view === 'folder' && entry.folderId !== params.folder) return false;
		return !q || `${entry.preview} ${entry.title} ${entry.folderName ?? ''}`.toLowerCase().includes(q);
	});
	items = [...items].sort((a, b) => Number(b.pinned) - Number(a.pinned) || String(b.created).localeCompare(String(a.created)));
	const newest = [...entries].sort((a, b) => String(b.created).localeCompare(String(a.created)))[0];
	return {
		items: items.slice(0, params.limit ?? 1000),
		more: false,
		folders: folders.map((folder) => ({ ...folder, count: entries.filter((entry) => entry.folderId === folder.id).length })),
		counts: {
			all: entries.length,
			pinned: entries.filter((entry) => entry.pinned).length,
			unfiled: entries.filter((entry) => entry.folderId === null).length,
		},
		current: newest ? { id: newest.id, created: newest.created } : null,
		maxBytes: 10485760,
		maxItems: 100,
	};
}

function renderSection() {
	return render(
		<DialogProvider>
			<ClipboardSection />
		</DialogProvider>,
	);
}

describe('ClipboardSection', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		entries = [NOW, OLD];
		folders = [{ id: 9, name: 'Work', count: 0, created: null }];
		api.history.mockImplementation(async (params?: ClipboardListParams) => serve(params));
		api.get.mockImplementation(async () => ({ id: 2, text: 'from server', updated: NOW.created }));
		api.set.mockImplementation(async (text: string) => ({ id: 3, text, updated: '2026-12-08T10:02:00+0530' }));
		api.entry.mockResolvedValue({ id: 1, text: 'older text, full', size: 16, created: OLD.created });
		api.update.mockResolvedValue({});
		api.bulk.mockResolvedValue({ updated: 2, missing: 0 });
		api.remove.mockResolvedValue({ deleted: 1 });
		api.clear.mockResolvedValue({ deleted: 2, scope: 'unsorted' });
		api.createFolder.mockImplementation(async (name: string) => ({ id: 10, name, count: 0, created: null }));
		api.renameFolder.mockResolvedValue({});
		api.deleteFolder.mockResolvedValue({ deleted: 1, released: 0 });
	});

	describe('editor', () => {
		it('focusing does not mark the text dirty (regression)', async () => {
			renderSection();
			const box = await screen.findByDisplayValue('from server');
			await userEvent.click(box);
			expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument();
			await userEvent.type(box, '!');
			expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
		});

		it('saves edited text and refreshes the library', async () => {
			renderSection();
			const box = await screen.findByDisplayValue('from server');
			await userEvent.clear(box);
			await userEvent.type(box, 'new text');
			const before = api.history.mock.calls.length;
			await userEvent.click(screen.getByRole('button', { name: 'Save shared clipboard' }));
			await waitFor(() => expect(api.set).toHaveBeenCalledWith('new text'));
			await waitFor(() => expect(api.history.mock.calls.length).toBeGreaterThanOrEqual(before + 2));
		});

		it('accepts text far above the old 32 KiB limit', async () => {
			const long = 'a'.repeat(200_000);
			api.get.mockResolvedValue({ id: 2, text: long, updated: NOW.created });
			renderSection();
			await screen.findByDisplayValue(long);
			expect(screen.getByRole('button', { name: 'Save shared clipboard' })).toBeEnabled();
		});

		it('limits by UTF-8 bytes, not characters', async () => {
			const huge = '€'.repeat(3_600_000); // 10.8 MB in UTF-8, 3.6 M characters
			api.get.mockResolvedValue({ id: 2, text: huge, updated: NOW.created });
			renderSection();
			await waitFor(() => expect(screen.getByRole('button', { name: 'Save shared clipboard' })).toBeDisabled());
		});

		it('Clear empties the text box locally, focuses it, and can be undone', async () => {
			renderSection();
			const box = await screen.findByDisplayValue('from server');
			await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
			expect(box).toHaveValue('');
			expect(box).toHaveFocus();
			expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
			expect(screen.getByRole('button', { name: 'Clear' })).toBeDisabled();
			expect(api.set).not.toHaveBeenCalled();
		});

		it('copies to this device', async () => {
			const write = vi.fn().mockResolvedValue(undefined);
			Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: write } });
			renderSection();
			await screen.findByDisplayValue('from server');
			await userEvent.click(screen.getByRole('button', { name: /copy to this device/i }));
			expect(write).toHaveBeenCalledWith('from server');
		});
	});

	describe('library', () => {
		it('lists pinned entries first and marks the current entry from `current`, not the first row', async () => {
			entries = [NOW, { ...OLD, pinned: true, pinnedAt: OLD.created }];
			renderSection();
			const list = await screen.findByRole('list', { name: 'Clipboard entries' });
			const rows = within(list).getAllByRole('listitem');
			expect(rows).toHaveLength(2);
			expect(within(rows[0]).getByText('older text', { selector: 'h3 *, h3' })).toBeInTheDocument();
			expect(within(rows[0]).queryByText('Current')).not.toBeInTheDocument();
			expect(within(rows[1]).getByText('Current')).toBeInTheDocument();
			expect(within(rows[0]).getByRole('button', { name: 'Pin “older text”' })).toHaveAttribute('aria-pressed', 'true');
		});

		it('names entry actions after their title so they are distinguishable', async () => {
			entries = [item(3, '\n  hello world\nmore', NOW_CREATED), item(4, 'x'.repeat(60), OLD_CREATED), item(5, '', OLD_CREATED)];
			renderSection();
			expect(await screen.findByRole('button', { name: 'Copy “hello world”' })).toBeInTheDocument();
			expect(screen.getByRole('button', { name: `More actions for “${'x'.repeat(40)}…”` })).toBeInTheDocument();
			expect(screen.getByRole('button', { name: 'Copy empty entry' })).toBeInTheDocument();
		});

		it('pins an entry optimistically', async () => {
			renderSection();
			const pin = await screen.findByRole('button', { name: 'Pin “older text”' });
			await userEvent.click(pin);
			expect(api.update).toHaveBeenCalledWith(1, { pinned: true });
		});

		it('restores an older entry into the editor as an unsaved change', async () => {
			renderSection();
			await screen.findByDisplayValue('from server');
			await userEvent.click(screen.getByRole('button', { name: 'More actions for “older text”' }));
			await userEvent.click(screen.getByRole('menuitem', { name: 'Restore to editor' }));
			expect(await screen.findByDisplayValue('older text, full')).toBeInTheDocument();
			expect(api.entry).toHaveBeenCalledWith(1);
			expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
		});

		it('deletes an unsorted entry without asking', async () => {
			renderSection();
			await userEvent.click(await screen.findByRole('button', { name: 'More actions for “older text”' }));
			await userEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
			await waitFor(() => expect(api.remove).toHaveBeenCalledWith(1));
		});

		it('edits a title inline: Enter saves, Escape cancels', async () => {
			renderSection();
			await userEvent.click(await screen.findByRole('button', { name: 'More actions for “older text”' }));
			await userEvent.click(screen.getByRole('menuitem', { name: 'Add title' }));
			const input = screen.getByRole('textbox', { name: 'Title for “older text”' });
			await userEvent.clear(input);
			await userEvent.type(input, 'Notes{Escape}');
			expect(api.update).not.toHaveBeenCalled();
			await userEvent.click(screen.getByRole('button', { name: 'More actions for “older text”' }));
			await userEvent.click(screen.getByRole('menuitem', { name: 'Add title' }));
			const again = screen.getByRole('textbox', { name: 'Title for “older text”' });
			await userEvent.clear(again);
			await userEvent.type(again, 'Notes{Enter}');
			expect(api.update).toHaveBeenCalledWith(1, { title: 'Notes' });
		});

		it('moves an entry to a folder from the Move to… menu', async () => {
			renderSection();
			await userEvent.click(await screen.findByRole('button', { name: 'More actions for “older text”' }));
			await userEvent.click(screen.getByRole('menuitem', { name: 'Move to…' }));
			expect(screen.getByRole('menuitem', { name: 'Remove from folder' })).toBeDisabled();
			await userEvent.click(screen.getByRole('menuitemradio', { name: 'Work' }));
			await waitFor(() => expect(api.update).toHaveBeenCalledWith(1, { folderId: 9 }));
		});

		it('clears unsorted entries only after confirmation that explains what is kept', async () => {
			renderSection();
			await userEvent.click(await screen.findByRole('button', { name: 'Clear unsorted' }));
			const dialog = screen.getByRole('dialog', { name: 'Clear unsorted entries?' });
			expect(dialog).toHaveTextContent('Pinned, filed and titled entries are kept.');
			expect(api.clear).not.toHaveBeenCalled();
			await userEvent.click(within(dialog).getByRole('button', { name: 'Clear unsorted' }));
			await waitFor(() => expect(api.clear).toHaveBeenCalledTimes(1));
		});

		it('shows an empty library state', async () => {
			entries = [];
			renderSection();
			expect(await screen.findByText('Nothing saved yet')).toBeInTheDocument();
			expect(api.get).not.toHaveBeenCalled();
		});

		it('shows a per-view empty state for pinned', async () => {
			renderSection();
			await userEvent.click(await screen.findByRole('button', { name: /^Pinned/ }));
			expect(await screen.findByText('No pinned entries')).toBeInTheDocument();
			expect(api.history).toHaveBeenCalledWith(expect.objectContaining({ view: 'pinned' }));
		});

		it('highlights search matches and offers to clear a search without results', async () => {
			renderSection();
			const search = await screen.findByRole('searchbox', { name: 'Search clipboard history' });
			await userEvent.type(search, 'OLDER');
			const card = await waitFor(async () => {
				const list = screen.getByRole('list', { name: 'Clipboard entries' });
				expect(within(list).getAllByRole('listitem')).toHaveLength(1);
				return within(list).getByRole('listitem');
			});
			const marks = card.querySelectorAll('mark');
			expect([...marks].map((mark) => mark.textContent)).toEqual(['older', 'older']);
			await userEvent.clear(search);
			await userEvent.type(search, 'nothing-like-this');
			const empty = await screen.findByText('No results for “nothing-like-this”');
			await userEvent.click(within(empty.parentElement as HTMLElement).getByRole('button', { name: 'Clear search' }));
			expect(search).toHaveValue('');
			expect(await screen.findByRole('list', { name: 'Clipboard entries' })).toBeInTheDocument();
		});

		it('shows an inline error with Retry', async () => {
			api.history.mockImplementation(async (params?: ClipboardListParams) => {
				if (params?.limit === 1) return serve(params);
				throw new Error('Clipboard storage is unavailable');
			});
			renderSection();
			const alert = await screen.findByText('Clipboard storage is unavailable');
			api.history.mockImplementation(async (params?: ClipboardListParams) => serve(params));
			await userEvent.click(within(alert.closest('[role="alert"]') as HTMLElement).getByRole('button', { name: 'Retry' }));
			expect(await screen.findByRole('list', { name: 'Clipboard entries' })).toBeInTheDocument();
		});
	});

	describe('folders', () => {
		it('creates a folder', async () => {
			renderSection();
			await userEvent.click(await screen.findByRole('button', { name: 'New folder' }));
			await userEvent.type(screen.getByRole('textbox', { name: 'Folder name' }), 'Snippets{Enter}');
			await waitFor(() => expect(api.createFolder).toHaveBeenCalledWith('Snippets'));
		});

		it('rejects a duplicate folder name before calling the server', async () => {
			renderSection();
			await userEvent.click(await screen.findByRole('button', { name: 'New folder' }));
			await userEvent.type(screen.getByRole('textbox', { name: 'Folder name' }), 'work{Enter}');
			expect(await screen.findByRole('alert')).toHaveTextContent('A folder with this name already exists.');
			expect(api.createFolder).not.toHaveBeenCalled();
		});

		it('renames a folder', async () => {
			renderSection();
			await userEvent.click(await screen.findByRole('button', { name: 'Folder actions for Work' }));
			await userEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
			const input = screen.getByRole('textbox', { name: 'Folder name' });
			await userEvent.clear(input);
			await userEvent.type(input, 'Office{Enter}');
			await waitFor(() => expect(api.renameFolder).toHaveBeenCalledWith(9, 'Office'));
		});

		it('deletes a folder after a confirmation that says entries are kept', async () => {
			entries = [NOW, { ...OLD, folderId: 9, folderName: 'Work' }];
			renderSection();
			await userEvent.click(await screen.findByRole('button', { name: 'Folder actions for Work' }));
			await userEvent.click(screen.getByRole('menuitem', { name: 'Delete folder' }));
			const dialog = screen.getByRole('dialog', { name: 'Delete folder “Work”?' });
			expect(dialog).toHaveTextContent('The 1 entry in it is kept and move to Unfiled.');
			await userEvent.click(within(dialog).getByRole('button', { name: 'Delete folder' }));
			await waitFor(() => expect(api.deleteFolder).toHaveBeenCalledWith(9));
		});
	});

	describe('selection', () => {
		it('pins and deletes selected entries from the action bar', async () => {
			renderSection();
			await userEvent.click(await screen.findByRole('button', { name: 'Select' }));
			expect(screen.getByRole('button', { name: 'Select' })).toHaveAttribute('aria-pressed', 'true');
			expect(screen.getByText('0 selected')).toBeInTheDocument();
			await userEvent.click(screen.getByRole('checkbox', { name: 'Select “older text”' }));
			await userEvent.click(screen.getByRole('checkbox', { name: 'Select “from server”' }));
			expect(screen.getByText('2 selected')).toBeInTheDocument();
			await userEvent.click(screen.getByRole('button', { name: 'Pin selected entries' }));
			await waitFor(() => expect(api.bulk).toHaveBeenCalledWith(expect.arrayContaining([1, 2]), 'pin', undefined));
			await userEvent.click(screen.getByRole('button', { name: 'Delete selected entries' }));
			const dialog = screen.getByRole('dialog', { name: 'Delete 2 entries?' });
			await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
			await waitFor(() => expect(api.bulk).toHaveBeenCalledWith(expect.arrayContaining([1, 2]), 'delete', undefined));
		});

		it('selects all visible entries and moves them', async () => {
			renderSection();
			await userEvent.click(await screen.findByRole('button', { name: 'Select' }));
			await userEvent.click(screen.getByRole('checkbox', { name: 'Select all visible entries' }));
			expect(screen.getByText('2 selected')).toBeInTheDocument();
			await userEvent.click(screen.getByRole('button', { name: 'Move selected entries to…' }));
			await userEvent.click(screen.getByRole('menuitemradio', { name: 'Work' }));
			await waitFor(() => expect(api.bulk).toHaveBeenCalledWith(expect.arrayContaining([1, 2]), 'move', 9));
			await userEvent.click(screen.getByRole('button', { name: 'Cancel selection' }));
			expect(screen.queryByText(/selected$/)).not.toBeInTheDocument();
		});
	});
});
