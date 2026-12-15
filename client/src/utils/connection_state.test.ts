import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	connection_state,
	MAX_BACKOFF_MS,
	poll_delay,
	report_success,
	report_unreachable,
	reset_connection_state,
	subscribe_connection,
} from './connection_state';

describe('connection_state', () => {
	afterEach(() => reset_connection_state());

	it('keeps the normal interval while healthy', () => {
		expect(connection_state()).toBe('online');
		expect(poll_delay(5000)).toBe(5000);
	});

	it('backs off exponentially with jitter after failures, capped at 60 s', () => {
		report_unreachable();
		expect(connection_state()).toBe('unreachable');
		expect(poll_delay(1000, () => 0.5)).toBe(2000);
		report_unreachable();
		report_unreachable();
		expect(poll_delay(1000, () => 0.5)).toBe(8000);
		expect(poll_delay(1000, () => 0)).toBe(6400);
		expect(poll_delay(1000, () => 1)).toBe(9600);
		for (let i = 0; i < 20; i++) report_unreachable();
		expect(poll_delay(1000, () => 0.5)).toBe(MAX_BACKOFF_MS);
		// A slow poller never polls faster than its own interval during an outage.
		reset_connection_state();
		report_unreachable();
		expect(poll_delay(30_000, () => 0.5)).toBe(30_000);
	});

	it('recovers on the next real response and notifies subscribers only on change', () => {
		const listener = vi.fn();
		const unsubscribe = subscribe_connection(listener);
		report_unreachable();
		report_unreachable();
		expect(listener).toHaveBeenCalledTimes(1);
		report_success();
		expect(connection_state()).toBe('online');
		expect(poll_delay(5000)).toBe(5000);
		expect(listener).toHaveBeenCalledTimes(2);
		unsubscribe();
		report_unreachable();
		expect(listener).toHaveBeenCalledTimes(2);
	});

	it('follows the browser online and offline events', () => {
		window.dispatchEvent(new Event('offline'));
		expect(connection_state()).toBe('offline');
		window.dispatchEvent(new Event('online'));
		expect(connection_state()).toBe('online');
	});
});
