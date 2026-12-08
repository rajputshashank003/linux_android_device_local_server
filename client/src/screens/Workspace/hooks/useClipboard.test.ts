import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import useClipboard from './useClipboard';

const api = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), history: vi.fn(), entry: vi.fn(), remove: vi.fn(), clear: vi.fn() }));
vi.mock('../../../utils/api_request/clipboard', () => ({ clipboardApi: api, CLIPBOARD_MAX_BYTES: 10 * 1024 * 1024 }));

const entry = { id: 5, preview: 'big', truncated: true, size: 5_000_000, lines: 1, created: '2026-12-08T10:00:00+0530' };

describe('useClipboard polling', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.useFakeTimers({ shouldAdvanceTime: true });
		api.history.mockResolvedValue({ items: [entry], maxBytes: 10485760, maxItems: 100 });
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

		api.history.mockResolvedValue({
			items: [{ ...entry, id: 6, created: '2026-12-08T10:05:00+0530' }, entry],
			maxBytes: 10485760,
			maxItems: 100,
		});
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
		api.history.mockResolvedValue({ items: [{ ...entry, id: 7, created: '2026-12-08T10:06:00+0530' }], maxBytes: 10485760, maxItems: 100 });
		await act(async () => {
			await vi.advanceTimersByTimeAsync(2600);
		});
		expect(result.current.text).toBe('my draft');
		expect(result.current.history[0].id).toBe(7);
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
			resolveSlow({ items: [entry], maxBytes: 10485760, maxItems: 100 });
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
});
