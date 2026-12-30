import { describe, expect, it } from 'vitest';
import type { CronJob } from '../../utils/api_request/cron';
import {
	build_expression,
	canonical_zone,
	change_kind,
	viewer_time,
	format_ms,
	format_uptime,
	job_state_label,
	job_tone,
	new_draft,
	parse_expression,
	until,
	zone_time,
} from './helpers';

const job = (extra: Partial<CronJob> = {}): CronJob => ({
	id: 1,
	name: 'Site',
	kind: 'health',
	schedule: '*/5 * * * *',
	description: 'Every 5 minutes',
	timezone: 'UTC',
	config: {
		url: 'https://example.com',
		method: 'GET',
		headers: [],
		body: '',
		timeout: 10,
		expectStatus: '2xx',
		keyword: '',
		keywordMode: 'contains',
		caseSensitive: false,
		followRedirects: true,
		insecureTls: false,
		maxMs: 0,
	},
	target: 'GET https://example.com',
	enabled: true,
	catchUp: 'once',
	retries: 0,
	retryDelay: 30,
	alert: true,
	alertAfter: 1,
	pauseAfter: 0,
	pausedReason: '',
	nextRunAt: null,
	lastRunAt: null,
	lastStatus: '',
	consecutiveFailures: 0,
	healthState: '',
	stateChangedAt: null,
	createdAt: null,
	updatedAt: null,
	deletedAt: null,
	running: false,
	queued: false,
	recent: [],
	...extra,
});

describe('schedule builder', () => {
	it('round-trips the friendly schedules', () => {
		for (const expression of [
			'*/15 * * * *',
			'* * * * *',
			'30 */2 * * *',
			'5 * * * *',
			'0 9 * * *',
			'30 7 * * 1-5',
			'0 9 * * 1,3',
			'0 0 1 * *',
		]) {
			expect(build_expression(parse_expression(expression))).toBe(expression);
		}
		expect(parse_expression('0 9 * * 1-5')).toMatchObject({ frequency: 'weekly', time: '09:00', days: [1, 2, 3, 4, 5] });
		expect(parse_expression('*/15 * * * *')).toMatchObject({ frequency: 'minutes', every: 15 });
	});

	it('keeps anything else as a raw cron expression', () => {
		for (const expression of ['@daily', '*/7 * * * *', '0 9-17 * * *', '0 0 13 * 5', '0 0 1 jan *']) {
			const builder = parse_expression(expression);
			expect(builder.frequency).toBe('custom');
			expect(build_expression(builder)).toBe(expression);
		}
	});

	it('writes weekday ranges compactly', () => {
		const builder = { ...parse_expression('0 9 * * 1'), days: [5, 1, 2, 3, 4] };
		expect(build_expression(builder)).toBe('0 9 * * 1-5');
		expect(build_expression({ ...builder, days: [0, 6] })).toBe('0 9 * * 0,6');
		expect(build_expression({ ...builder, days: [1, 2, 4] })).toBe('0 9 * * 1,2,4');
	});
});

describe('canonical_zone', () => {
	it('swaps a browser alias for the server name with the same clock, and leaves real differences alone', () => {
		const known = ['UTC', 'Asia/Calcutta', 'Asia/Kolkata', 'Europe/London'];
		expect(canonical_zone('Asia/Calcutta', known, 'Asia/Kolkata')).toBe('Asia/Kolkata');
		expect(canonical_zone('Asia/Kolkata', known, 'UTC')).toBe('Asia/Kolkata');
		expect(canonical_zone('America/New_York', known, 'Europe/London')).toBe('America/New_York');
		expect(canonical_zone('Asia/Calcutta', [], 'Asia/Kolkata')).toBe('Asia/Calcutta');
	});
});

describe('viewer_time', () => {
	it('shows the viewer clock only when it differs from the job clock', () => {
		const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
		expect(viewer_time('2026-12-30T05:30:00Z', zone)).toBeNull();
		const far = zone === 'Pacific/Kiritimati' ? 'Pacific/Pago_Pago' : 'Pacific/Kiritimati';
		expect(viewer_time('2026-12-30T05:30:00Z', far)).toBe(zone_time('2026-12-30T05:30:00Z', zone));
	});
});

describe('drafts', () => {
	it('starts with catch-up once and keeps the URL when the type changes', () => {
		const draft = { ...new_draft('http', 'UTC', '// code'), catchUp: 'all' as const };
		draft.config = { ...draft.config, url: 'https://a.example', method: 'POST' } as typeof draft.config;
		expect(new_draft('http', 'UTC', '').catchUp).toBe('once');
		const health = change_kind(draft, 'health', '// code');
		expect(health.catchUp).toBe('once'); // a health check cannot replay every missed run
		expect(health.config).toMatchObject({ url: 'https://a.example', method: 'GET', timeout: 10 });
		expect(change_kind(health, 'script', '// code').config).toMatchObject({ code: '// code', memoryMb: 64 });
	});
});

describe('labels', () => {
	it('names the job state, queued and running first', () => {
		expect(job_state_label(job({ queued: true }))).toBe('Queued');
		expect(job_state_label(job({ running: true, queued: true }))).toBe('Running');
		expect(job_state_label(job({ consecutiveFailures: 2 }))).toBe('Down');
		expect(job_state_label(job({ kind: 'http', consecutiveFailures: 3 }))).toBe('Failing ×3');
		expect(job_state_label(job({ enabled: false }))).toBe('Paused');
		expect(job_tone(job({ queued: true }))).toBe('busy');
		expect(job_tone(job({ lastStatus: 'success' }))).toBe('ok');
	});

	it('formats durations, uptime and times', () => {
		expect([format_ms(85), format_ms(2400), format_ms(65_000), format_ms(null)]).toEqual(['85 ms', '2.4 s', '1 min 5 s', '—']);
		expect([format_uptime(100), format_uptime(99.5), format_uptime(87.25), format_uptime(null)]).toEqual(['100%', '99.50%', '87.3%', '—']);
		const now = Date.parse('2026-12-30T10:00:00Z');
		expect(until('2026-12-30T10:00:10Z', now)).toBe('now');
		expect(until('2026-12-30T10:20:00Z', now)).toBe('in 20 min');
		expect(until('2026-12-31T10:00:00Z', now)).toBe('in 24 h');
		expect(zone_time('2026-12-30T03:30:00Z', 'Asia/Kolkata')).toMatch(/09:00/);
		expect(zone_time('2026-12-30T03:30:00Z', 'Not/AZone')).not.toBe('—');
	});
});
