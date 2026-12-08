import { describe, expect, it } from 'vitest';
import { formatBytes, formatDateTime, formatDuration, formatRelative } from './format';

describe('format helpers', () => {
	it('formats byte sizes with units', () => {
		expect(formatBytes(12)).toBe('12 B');
		expect(formatBytes(1536)).toBe('1.5 KB');
		expect(formatBytes(50 * 1024 * 1024)).toBe('50 MB');
		expect(formatBytes(null)).toBe('—');
		expect(formatBytes(-1)).toBe('—');
	});
	it('formats relative times and durations', () => {
		const now = Date.parse('2026-12-08T12:00:00Z');
		expect(formatRelative('2026-12-08T11:59:50Z', now)).toBe('just now');
		expect(formatRelative('2026-12-08T11:50:00Z', now)).toBe('10 min ago');
		expect(formatRelative(now / 1000 - 7200, now)).toBe('2 h ago');
		expect(formatRelative('nope', now)).toBe('—');
		expect(formatDuration(3725)).toBe('1h 2m');
		expect(formatDuration(65)).toBe('1m 5s');
	});
	it('returns a dash for invalid dates', () => {
		expect(formatDateTime(undefined)).toBe('—');
		expect(formatDateTime('2026-12-08T16:55:44+05:30')).not.toBe('—');
	});
});
