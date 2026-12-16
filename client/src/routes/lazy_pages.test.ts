import { describe, expect, it, vi } from 'vitest';

import { CHUNK_RETRY_MS, with_retry } from './lazy_pages';

const page = { default: () => null };

describe('with_retry', () => {
	it('fetches the page code once more after a failure', async () => {
		vi.useFakeTimers();
		const loader = vi.fn().mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(page);
		const result = with_retry(loader)();
		await vi.advanceTimersByTimeAsync(CHUNK_RETRY_MS);
		await expect(result).resolves.toBe(page);
		expect(loader).toHaveBeenCalledTimes(2);
		vi.useRealTimers();
	});

	it('gives up after the second failure so the error boundary can offer Reload', async () => {
		vi.useFakeTimers();
		const loader = vi.fn().mockRejectedValue(new Error('404'));
		const result = with_retry(loader)();
		const settled = expect(result).rejects.toThrow('404');
		await vi.advanceTimersByTimeAsync(CHUNK_RETRY_MS);
		await settled;
		expect(loader).toHaveBeenCalledTimes(2);
		vi.useRealTimers();
	});

	it('does not wait when the first fetch works', async () => {
		const loader = vi.fn().mockResolvedValue(page);
		await expect(with_retry(loader)()).resolves.toBe(page);
		expect(loader).toHaveBeenCalledTimes(1);
	});
});
