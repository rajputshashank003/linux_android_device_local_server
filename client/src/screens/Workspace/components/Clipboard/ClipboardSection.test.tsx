import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DialogProvider } from '../../../../components/Dialog/DialogContext';
import ClipboardSection from './ClipboardSection';

const api = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), history: vi.fn(), entry: vi.fn(), remove: vi.fn(), clear: vi.fn() }));
vi.mock('../../../../utils/api_request/clipboard', () => ({ clipboardApi: api, CLIPBOARD_MAX_BYTES: 10 * 1024 * 1024 }));

const item = (id: number, preview: string, created: string, extra = {}) => ({
	id,
	preview,
	truncated: false,
	size: preview.length,
	lines: 1,
	created,
	...extra,
});
const NOW = item(2, 'from server', '2026-12-08T10:01:00+0530');
const OLD = item(1, 'older text', '2026-12-08T10:00:00+0530');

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
		api.history.mockResolvedValue({ items: [NOW, OLD], maxBytes: 10485760, maxItems: 100 });
		api.get.mockResolvedValue({ id: 2, text: 'from server', updated: NOW.created });
		api.set.mockImplementation(async (text: string) => ({ id: 3, text, updated: '2026-12-08T10:02:00+0530' }));
		api.entry.mockResolvedValue({ id: 1, text: 'older text, full', size: 16, created: OLD.created });
		api.remove.mockResolvedValue({ deleted: 1 });
		api.clear.mockResolvedValue({ deleted: 2 });
	});

	it('focusing does not mark the text dirty (regression)', async () => {
		renderSection();
		const box = await screen.findByDisplayValue('from server');
		await userEvent.click(box);
		expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument();
		await userEvent.type(box, '!');
		expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
	});

	it('saves edited text', async () => {
		renderSection();
		const box = await screen.findByDisplayValue('from server');
		await userEvent.clear(box);
		await userEvent.type(box, 'new text');
		await userEvent.click(screen.getByRole('button', { name: 'Save shared clipboard' }));
		await waitFor(() => expect(api.set).toHaveBeenCalledWith('new text'));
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

	it('shows history newest first with the current entry marked', async () => {
		renderSection();
		const list = await screen.findByRole('list');
		const rows = within(list).getAllByRole('listitem');
		expect(rows).toHaveLength(2);
		expect(within(rows[0]).getByText('Current')).toBeInTheDocument();
		expect(within(rows[1]).getByText('older text')).toBeInTheDocument();
	});

	it('restores an older entry into the editor as an unsaved change', async () => {
		renderSection();
		await screen.findByDisplayValue('from server');
		await userEvent.click(screen.getByRole('button', { name: 'Restore “older text”' }));
		expect(await screen.findByDisplayValue('older text, full')).toBeInTheDocument();
		expect(api.entry).toHaveBeenCalledWith(1);
		expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
	});

	it('deletes a single entry', async () => {
		renderSection();
		const list = await screen.findByRole('list');
		const rows = within(list).getAllByRole('listitem');
		await userEvent.click(within(rows[1]).getByRole('button', { name: 'Delete “older text”' }));
		await waitFor(() => expect(api.remove).toHaveBeenCalledWith(1));
	});

	it('clears all history only after confirmation', async () => {
		renderSection();
		await userEvent.click(await screen.findByRole('button', { name: 'Clear all' }));
		expect(api.clear).not.toHaveBeenCalled();
		const dialog = screen.getByRole('dialog', { name: 'Clear clipboard history?' });
		await userEvent.click(within(dialog).getByRole('button', { name: 'Clear history' }));
		await waitFor(() => expect(api.clear).toHaveBeenCalledTimes(1));
	});

	it('names entry actions after their first line so they are distinguishable', async () => {
		api.history.mockResolvedValue({
			items: [item(3, '\n  hello world\nmore', NOW.created), item(4, 'x'.repeat(60), OLD.created), item(5, '', OLD.created)],
			maxBytes: 10485760,
			maxItems: 100,
		});
		renderSection();
		expect(await screen.findByRole('button', { name: 'Copy “hello world”' })).toBeInTheDocument();
		expect(screen.getByRole('button', { name: `Delete “${'x'.repeat(40)}…”` })).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Delete empty entry' })).toBeInTheDocument();
	});

	it('shows an empty history state', async () => {
		api.history.mockResolvedValue({ items: [], maxBytes: 10485760, maxItems: 100 });
		renderSection();
		expect(await screen.findByText('Nothing saved yet. Saved text appears here.')).toBeInTheDocument();
		expect(api.get).not.toHaveBeenCalled();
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
