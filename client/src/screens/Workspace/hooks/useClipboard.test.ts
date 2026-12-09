import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import useClipboard from './useClipboard';

const api = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), history: vi.fn(), entry: vi.fn(), remove: vi.fn(), clear: vi.fn() }));
vi.mock('../../../utils/api_request/clipboard', () => ({ clipboardApi: api, CLIPBOARD_MAX_BYTES: 10 * 1024 * 1024 }));

const entry = { id: 5, preview: 'big', truncated: true, size: 5_000_000, lines: 1, created: '2026-12-08T10:00:00+0530' };
/** The history response; `current` (not items[0]) identifies the shared clipboard. */
const listing = (items: (typeof entry)[], current = items[0]) => ({
	items,
	more: false,
	folders: [],
	counts: { all: items.length, pinned: 0, unfiled: items.length },
	current: current ? { id: current.id, created: current.created } : null,
	maxBytes: 10485760,
	maxItems: 100,
});

describe('useClipboard polling', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.useFakeTimers({ shouldAdvanceTime: true });
		api.history.mockResolvedValue(listing([entry]));
		api.get.mockResolvedValue({ id: 5, text: 'big text', updated: entry.created });
	});
	afterEach(() => vi.useRealTimers());

	it('downloads the full text only when the newest entry changes', async () => {
		const { result } = renderHook(() => useClipboard());
		await waitFor(() => expect(result.current.text).toBe('big text'));
		await act(async () => {
			await vi.advanceTimersByTimeAsync(7600);
		});
		expect(api.history.mock.calls.length).toBeGreaterThanOrEqual(3);
		expect(api.get).toHaveBeenCalledTimes(1);

		api.history.mockResolvedValue(listing([{ ...entry, id: 6, created: '2026-12-08T10:05:00+0530' }, entry]));
		api.get.mockResolvedValue({ id: 6, text: 'newer', updated: '2026-12-08T10:05:00+0530' });
		await act(async () => {
			await vi.advanceTimersByTimeAsync(2600);
		});
		await waitFor(() => expect(result.current.text).toBe('newer'));
		expect(api.get).toHaveBeenCalledTimes(2);
	});

	it('keeps unsaved edits when another device saves', async () => {
		const { result } = renderHook(() => useClipboard());
		await waitFor(() => expect(result.current.text).toBe('big text'));
		act(() => result.current.setText('my draft'));
		api.history.mockResolvedValue(listing([{ ...entry, id: 7, created: '2026-12-08T10:06:00+0530' }]));
		await act(async () => {
			await vi.advanceTimersByTimeAsync(2600);
		});
		expect(result.current.text).toBe('my draft');
		expect(result.current.currentId).toBe(7);
	});

	it('applies a slow response instead of letting later polls supersede it', async () => {
		let resolveSlow: (value: unknown) => void = () => undefined;
		api.history.mockImplementationOnce(() => new Promise((resolve) => (resolveSlow = resolve)));
		const { result } = renderHook(() => useClipboard());
		await act(async () => {
			await vi.advanceTimersByTimeAsync(8000);
		});
		// Polls while the first request is still pending are skipped, not stacked.
		expect(api.history).toHaveBeenCalledTimes(1);
		await act(async () => {
			resolveSlow(listing([entry]));
		});
		await waitFor(() => expect(result.current.text).toBe('big text'));
		expect(result.current.loading).toBe(false);
	});

	it('does not poll while the tab is hidden', async () => {
		const { result } = renderHook(() => useClipboard());
		await waitFor(() => expect(result.current.text).toBe('big text'));
		const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
		act(() => {
			document.dispatchEvent(new Event('visibilitychange'));
		});
		const before = api.history.mock.calls.length;
		await act(async () => {
			await vi.advanceTimersByTimeAsync(10000);
		});
		expect(api.history.mock.calls.length).toBe(before);
		visibility.mockReturnValue('visible');
		act(() => {
			document.dispatchEvent(new Event('visibilitychange'));
		});
		expect(api.history.mock.calls.length).toBe(before + 1);
		visibility.mockRestore();
	});

	it('keeps polling after a failed save', async () => {
		const { result } = renderHook(() => useClipboard());
		await waitFor(() => expect(result.current.text).toBe('big text'));
		api.set.mockRejectedValueOnce(new Error('offline'));
		act(() => result.current.setText('draft'));
		await act(async () => {
			await result.current.save();
		});
		const before = api.history.mock.calls.length;
		await act(async () => {
			await vi.advanceTimersByTimeAsync(2600);
		});
		expect(api.history.mock.calls.length).toBeGreaterThan(before);
	});

	it('uses `current`, not items[0], to detect a new clipboard (regression: pins reorder items)', async () => {
		const pinnedOld = { ...entry, id: 1, created: '2026-12-01T10:00:00+0530' };
		api.history.mockResolvedValue(listing([pinnedOld, entry], entry));
		const { result } = renderHook(() => useClipboard());
		await waitFor(() => expect(result.current.text).toBe('big text'));
		expect(result.current.currentId).toBe(5);
		expect(result.current.updated).toBe(entry.created);
		expect(api.history).toHaveBeenCalledWith({ limit: 1 });
		await act(async () => {
			await vi.advanceTimersByTimeAsync(5200);
		});
		expect(api.get).toHaveBeenCalledTimes(1);
	});

	it('clear empties the text box as an unsaved change and returns the previous text', async () => {
		const { result } = renderHook(() => useClipboard());
		await waitFor(() => expect(result.current.text).toBe('big text'));
		let previous = '';
		act(() => {
			previous = result.current.clear();
		});
		expect(previous).toBe('big text');
		expect(result.current.text).toBe('');
		expect(result.current.dirty).toBe(true);
		expect(api.set).not.toHaveBeenCalled();
	});

	it('restoreText puts text in the editor without saving it', async () => {
		const { result } = renderHook(() => useClipboard());
		await waitFor(() => expect(result.current.text).toBe('big text'));
		act(() => result.current.restoreText('older'));
		expect(result.current.text).toBe('older');
		expect(result.current.dirty).toBe(true);
		expect(api.set).not.toHaveBeenCalled();
	});

	it('calls onSaved after a successful save', async () => {
		const onSaved = vi.fn();
		api.set.mockResolvedValue({ id: 6, text: 'x', updated: null });
		const { result } = renderHook(() => useClipboard({ onSaved }));
		await waitFor(() => expect(result.current.text).toBe('big text'));
		act(() => result.current.setText('x'));
		await act(async () => {
			await result.current.save();
		});
		expect(api.set).toHaveBeenCalledWith('x');
		expect(onSaved).toHaveBeenCalledTimes(1);
	});
});
