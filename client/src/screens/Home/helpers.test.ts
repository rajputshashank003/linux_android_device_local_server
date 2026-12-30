import { describe, expect, it } from 'vitest';
import { greeting_for, insights_for, links_label, memory_percent, storage_percent, tone_of, uptime_label } from './helpers';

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

describe('links_label', () => {
	it('says one link, not one links', () => {
		expect(links_label(1)).toBe('1 link');
		expect(links_label(4)).toBe('4 links');
	});
});

describe('insights_for', () => {
	const healthy = {
		tunnel: { state: 'ok' },
		resources: { memoryAvailablePercent: 50, storage: { usedPercent: 40 } },
		model: { activeModel: 'local-1' },
	};

	it('is empty before anything has loaded and when all is well', () => {
		expect(insights_for({ health: null, sessions: null, apps: null })).toEqual([]);
		expect(insights_for({ health: healthy, sessions: [{ state: 'running' }], apps: [{ status: 'running' }] })).toEqual([]);
	});

	it('lists problems first, from live values only', () => {
		const found = insights_for({
			health: { tunnel: { state: 'down' }, resources: { memoryAvailablePercent: 5, storage: { usedPercent: 90 } }, model: {} },
			sessions: [{ state: 'exited' }],
			apps: [{ status: 'failed' }, { status: 'stopped' }],
		});
		expect(found.map((item) => item.key)).toEqual(['tunnel', 'memory', 'storage', 'apps', 'model', 'shell']);
		expect(found[0]).toMatchObject({ tone: 'bad', title: 'Tunnel is down' });
		expect(found[1]).toMatchObject({ tone: 'bad', title: 'Memory is 95% used' });
		expect(found[2]).toMatchObject({ tone: 'warn', title: 'Storage is 90% full' });
		expect(found[3]).toMatchObject({ tone: 'bad', title: '1 app failed' });
	});

	it('flags failing cron jobs before auto-paused ones', () => {
		const base = { health: healthy, sessions: [{ state: 'running' }], apps: [] };
		const failing = insights_for({ ...base, cron: { failing: 4, failingNames: ['Site', 'API', 'Backup'], autoPaused: 1 } });
		expect(failing).toEqual([
			expect.objectContaining({
				key: 'cron',
				tone: 'bad',
				title: '4 cron jobs failing',
				text: expect.stringContaining('Site, API, Backup and more'),
			}),
		]);
		expect(insights_for({ ...base, cron: { failing: 0, failingNames: [], autoPaused: 1 } })[0]).toMatchObject({
			tone: 'warn',
			title: '1 cron job paused after failures',
		});
		expect(insights_for({ ...base, cron: { failing: 0, failingNames: [], autoPaused: 0 } })).toEqual([]);
	});

	it('does not flag apps that are still on their way up', () => {
		const found = insights_for({ health: healthy, sessions: [{ state: 'running' }], apps: [{ status: 'queued' }, { status: 'starting' }] });
		expect(found).toEqual([]);
		const stopped = insights_for({
			health: healthy,
			sessions: [{ state: 'running' }],
			apps: [{ status: 'stopped' }, { status: 'stopped' }],
		});
		expect(stopped[0]).toMatchObject({ key: 'apps', tone: 'warn', title: '2 apps stopped' });
	});
});
