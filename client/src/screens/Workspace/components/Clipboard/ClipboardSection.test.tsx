import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ClipboardSection from './ClipboardSection';

const api = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }));
vi.mock('../../../../utils/api_request/clipboard', () => ({ clipboardApi: api, CLIPBOARD_MAX_BYTES: 32768 }));

describe('ClipboardSection', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		api.get.mockResolvedValue({ text: 'from server', updated: '2026-12-08T10:00:00Z' });
		api.set.mockImplementation(async (text: string) => ({ text, updated: '2026-12-08T10:01:00Z' }));
	});

	it('focusing does not mark the text dirty (regression)', async () => {
		render(<ClipboardSection />);
		const box = await screen.findByDisplayValue('from server');
		await userEvent.click(box);
		expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument();
		await userEvent.type(box, '!');
		expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
	});

	it('saves edited text', async () => {
		render(<ClipboardSection />);
		const box = await screen.findByDisplayValue('from server');
		await userEvent.clear(box);
		await userEvent.type(box, 'new text');
		await userEvent.click(screen.getByRole('button', { name: 'Save shared clipboard' }));
		await waitFor(() => expect(api.set).toHaveBeenCalledWith('new text'));
	});

	it('limits by UTF-8 bytes, not characters', async () => {
		api.get.mockResolvedValue({ text: '€'.repeat(11000), updated: null });
		render(<ClipboardSection />);
		await screen.findByDisplayValue('€'.repeat(11000));
		expect(screen.getByRole('button', { name: 'Save shared clipboard' })).toBeDisabled();
	});

	it('copies to this device', async () => {
		const write = vi.fn().mockResolvedValue(undefined);
		Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: write } });
		render(<ClipboardSection />);
		await screen.findByDisplayValue('from server');
		await userEvent.click(screen.getByRole('button', { name: /copy to this device/i }));
		expect(write).toHaveBeenCalledWith('from server');
	});
});
