import { describe, expect, it } from 'vitest';
import { greeting_for, memory_percent, storage_percent, tone_of, uptime_label } from './helpers';

describe('greeting_for', () => {
	it('follows the local hour, including the boundaries', () => {
		expect(greeting_for(0)).toBe('Working late');
		expect(greeting_for(4)).toBe('Working late');
		expect(greeting_for(5)).toBe('Good morning');
		expect(greeting_for(11)).toBe('Good morning');
		expect(greeting_for(12)).toBe('Good afternoon');
		expect(greeting_for(17)).toBe('Good evening');
		expect(greeting_for(23)).toBe('Good evening');
	});
});

describe('tone_of', () => {
	it('maps server state words and never alarms on unknown ones', () => {
		expect(tone_of('OK')).toBe('ok');
		expect(tone_of('degraded')).toBe('warn');
		expect(tone_of('down')).toBe('bad');
		expect(tone_of('something-new')).toBe('idle');
		expect(tone_of(undefined)).toBe('idle');
		expect(tone_of(3)).toBe('idle');
	});
});

describe('uptime_label', () => {
	it('picks days, hours or minutes', () => {
		expect(uptime_label(3 * 86400 + 4 * 3600)).toBe('Up 3 d 4 h');
		expect(uptime_label(2 * 3600 + 5 * 60)).toBe('Up 2 h 5 min');
		expect(uptime_label(20)).toBe('Up 1 min');
	});

	it('is empty for missing or invalid values', () => {
		expect(uptime_label(null)).toBe('');
		expect(uptime_label(-5)).toBe('');
		expect(uptime_label(Number.NaN)).toBe('');
	});
});

describe('memory_percent and storage_percent', () => {
	it('read the snapshot or return null', () => {
		expect(memory_percent({ resources: { memoryAvailablePercent: 37.6 } })).toBe(62);
		expect(storage_percent({ resources: { storage: { usedPercent: 81.2 } } })).toBe(81);
		expect(memory_percent(null)).toBeNull();
		expect(memory_percent({ resources: { memoryAvailablePercent: null } })).toBeNull();
		expect(storage_percent({})).toBeNull();
	});
});
