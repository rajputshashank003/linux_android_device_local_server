import type {
	CronDraft,
	CronHttpConfig,
	CronJob,
	CronKind,
	CronRunStatus,
	CronScriptConfig,
	CronTrigger,
} from '../../utils/api_request/cron';

export type Tone = 'ok' | 'bad' | 'warn' | 'idle' | 'busy';

export const KIND_LABELS: Record<CronKind, string> = { http: 'HTTP request', health: 'Health check', script: 'JavaScript' };
export const KIND_HINTS: Record<CronKind, string> = {
	http: 'Call a URL: a webhook, an API, a page to keep warm.',
	health: 'Check that a site or route answers, and get told when it goes down.',
	script: 'Run your own JavaScript: fetch data, log it, return a value.',
};
export const STATUS_LABELS: Record<CronRunStatus, string> = {
	queued: 'Queued',
	running: 'Running',
	success: 'Succeeded',
	failed: 'Failed',
	timeout: 'Timed out',
	skipped: 'Skipped',
	interrupted: 'Interrupted',
};
export const TRIGGER_LABELS: Record<CronTrigger, string> = {
	schedule: 'Scheduled',
	manual: 'Run now',
	'catch-up': 'Catch-up',
	missed: 'Missed',
	test: 'Test',
};

export const run_tone = (status: string): Tone => {
	if (status === 'success') return 'ok';
	if (status === 'failed' || status === 'timeout' || status === 'interrupted') return 'bad';
	if (status === 'running' || status === 'queued') return 'busy';
	if (status === 'skipped') return 'warn';
	return 'idle';
};

/** The job's dot: running, failing, paused, healthy or never run. */
export const job_tone = (
	job: Pick<CronJob, 'running' | 'queued' | 'enabled' | 'consecutiveFailures' | 'lastStatus' | 'deletedAt'>,
): Tone => {
	if (job.running || job.queued) return 'busy';
	if (job.consecutiveFailures > 0) return 'bad';
	if (!job.enabled || job.deletedAt) return 'idle';
	return job.lastStatus === 'success' ? 'ok' : 'idle';
};

export const job_state_label = (job: CronJob): string => {
	if (job.deletedAt) return 'Deleted';
	if (job.running) return 'Running';
	if (job.queued) return 'Queued';
	if (job.consecutiveFailures > 0)
		return job.kind === 'health' ? 'Down' : `Failing${job.consecutiveFailures > 1 ? ` ×${job.consecutiveFailures}` : ''}`;
	if (!job.enabled) return 'Paused';
	if (job.kind === 'health' && job.healthState === 'up') return 'Up';
	if (job.lastStatus === 'success') return 'Healthy';
	return 'Waiting';
};

export const TONE_BADGE: Record<Tone, string> = { ok: 'success', bad: 'danger', warn: 'warning', idle: '', busy: 'info' };

/** "85 ms", "2.4 s", "3 min 5 s". */
export const format_ms = (value: number | null | undefined): string => {
	if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
	if (value < 1000) return `${Math.round(value)} ms`;
	if (value < 60_000) return `${(value / 1000).toFixed(value < 10_000 ? 1 : 0)} s`;
	const minutes = Math.floor(value / 60_000);
	return `${minutes} min ${Math.round((value % 60_000) / 1000)} s`;
};

export const format_uptime = (value: number | null | undefined): string => {
	if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
	if (value >= 99.995) return '100%';
	if (value <= 0) return '0%';
	return `${value.toFixed(value >= 99 ? 2 : 1)}%`;
};

/** "in 3 min", "in 2 h", "now"; empty when unknown. */
export const until = (iso: string | null | undefined, now = Date.now()): string => {
	if (!iso) return '';
	const ms = new Date(iso).getTime() - now;
	if (!Number.isFinite(ms)) return '';
	if (ms <= 30_000) return 'now';
	const minutes = Math.round(ms / 60_000);
	if (minutes < 60) return `in ${minutes} min`;
	const hours = Math.round(minutes / 60);
	if (hours < 48) return `in ${hours} h`;
	return `in ${Math.round(hours / 24)} days`;
};

/** A time in the job's timezone: "Mon 30 Dec, 09:00". Falls back to the browser's zone when it is unknown. */
export const zone_time = (iso: string | null | undefined, timezone: string): string => {
	if (!iso) return '—';
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '—';
	const options: Intl.DateTimeFormatOptions = {
		weekday: 'short',
		day: 'numeric',
		month: 'short',
		hour: '2-digit',
		minute: '2-digit',
		hour12: false,
	};
	try {
		return new Intl.DateTimeFormat(undefined, { ...options, timeZone: timezone }).format(date);
	} catch {
		return new Intl.DateTimeFormat(undefined, options).format(date);
	}
};

export const browser_timezone = (): string => {
	try {
		return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
	} catch {
		return 'UTC';
	}
};

/** The time as the viewer reads it, when that differs from the job's own clock (null when both show the same). */
export const viewer_time = (iso: string, timezone: string): string | null => {
	const here = browser_timezone();
	return zone_time(iso, here) === zone_time(iso, timezone) ? null : zone_time(iso, here);
};

const offsets = (zone: string): string | null => {
	try {
		const format = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' });
		return [Date.UTC(2026, 0, 15), Date.UTC(2026, 6, 15)].map((at) => format.format(at).split(' ').pop()).join('|');
	} catch {
		return null;
	}
};

/**
 * The default zone for a new job: the server's own zone when it keeps the same clock all year as the browser's (so
 * Asia/Calcutta, an old alias the browser may report, shows as the server's Asia/Kolkata), otherwise the browser's.
 */
export const canonical_zone = (zone: string, known: string[], preferred: string): string => {
	if (!known.length || zone === preferred || !known.includes(preferred)) return zone;
	const mine = offsets(zone);
	return mine && offsets(preferred) === mine ? preferred : zone;
};

// ---- Schedule builder ---------------------------------------------------------------------------------------------

export type Frequency = 'minutes' | 'hours' | 'daily' | 'weekly' | 'monthly' | 'custom';
export type Builder = {
	frequency: Frequency;
	/** Every N minutes or hours. */
	every: number;
	/** Minute past the hour for "hours". */
	minute: number;
	/** "HH:MM" for daily, weekly and monthly. */
	time: string;
	/** Cron weekdays (0 = Sunday) for weekly. */
	days: number[];
	dayOfMonth: number;
	expression: string;
};

export const MINUTE_STEPS = [1, 2, 5, 10, 15, 20, 30];
export const HOUR_STEPS = [1, 2, 3, 4, 6, 8, 12];
export const WEEKDAYS: Array<{ value: number; short: string; label: string }> = [
	{ value: 1, short: 'Mon', label: 'Monday' },
	{ value: 2, short: 'Tue', label: 'Tuesday' },
	{ value: 3, short: 'Wed', label: 'Wednesday' },
	{ value: 4, short: 'Thu', label: 'Thursday' },
	{ value: 5, short: 'Fri', label: 'Friday' },
	{ value: 6, short: 'Sat', label: 'Saturday' },
	{ value: 0, short: 'Sun', label: 'Sunday' },
];
export const FREQUENCIES: Array<{ value: Frequency; label: string }> = [
	{ value: 'minutes', label: 'Minutes' },
	{ value: 'hours', label: 'Hourly' },
	{ value: 'daily', label: 'Daily' },
	{ value: 'weekly', label: 'Weekly' },
	{ value: 'monthly', label: 'Monthly' },
	{ value: 'custom', label: 'Cron' },
];

const time_parts = (time: string): [number, number] => {
	const match = /^(\d{1,2}):(\d{2})$/.exec(time);
	if (!match) return [9, 0];
	return [Math.min(23, Number(match[1])), Math.min(59, Number(match[2]))];
};

const pad = (value: number) => String(value).padStart(2, '0');

/** Weekday list as cron text, with Mon-Fri style ranges: [1,2,3,4,5] -> "1-5". */
const day_field = (days: number[]): string => {
	const sorted = [...new Set(days)].sort((a, b) => a - b);
	if (!sorted.length) return '*';
	const parts: string[] = [];
	let start = sorted[0];
	let previous = sorted[0];
	for (const day of [...sorted.slice(1), Number.NaN]) {
		if (day === previous + 1) {
			previous = day;
			continue;
		}
		parts.push(previous - start >= 2 ? `${start}-${previous}` : start === previous ? `${start}` : `${start},${previous}`);
		start = day;
		previous = day;
	}
	return parts.join(',');
};

/** The cron expression a builder state stands for. */
export const build_expression = (builder: Builder): string => {
	const [hour, minute] = time_parts(builder.time);
	switch (builder.frequency) {
		case 'minutes':
			return builder.every <= 1 ? '* * * * *' : `*/${builder.every} * * * *`;
		case 'hours':
			return `${builder.minute} ${builder.every <= 1 ? '*' : `*/${builder.every}`} * * *`;
		case 'daily':
			return `${minute} ${hour} * * *`;
		case 'weekly':
			return `${minute} ${hour} * * ${day_field(builder.days.length ? builder.days : [1])}`;
		case 'monthly':
			return `${minute} ${hour} ${builder.dayOfMonth} * *`;
		default:
			return builder.expression.trim();
	}
};

const DEFAULT_BUILDER: Builder = {
	frequency: 'daily',
	every: 15,
	minute: 0,
	time: '09:00',
	days: [1, 2, 3, 4, 5],
	dayOfMonth: 1,
	expression: '0 9 * * *',
};

const expand_days = (field: string): number[] | null => {
	const days: number[] = [];
	for (const part of field.split(',')) {
		const range = /^(\d)-(\d)$/.exec(part);
		if (range) {
			const [from, to] = [Number(range[1]), Number(range[2])];
			if (from > to) return null;
			for (let day = from; day <= to; day += 1) days.push(day % 7);
		} else if (/^\d$/.test(part)) days.push(Number(part) % 7);
		else return null;
	}
	return days;
};

/** The friendliest builder for an expression; anything it cannot show exactly becomes "custom". */
export const parse_expression = (expression: string): Builder => {
	const text = expression.trim().replace(/\s+/g, ' ');
	const custom: Builder = { ...DEFAULT_BUILDER, frequency: 'custom', expression: text };
	const fields = text.split(' ');
	if (fields.length !== 5) return custom;
	const [minute, hour, dom, month, dow] = fields;
	if (month !== '*') return custom;
	const step = (field: string) => (field === '*' ? 1 : /^\*\/(\d+)$/.test(field) ? Number(field.slice(2)) : null);
	const number = (field: string, max: number) => (/^\d{1,2}$/.test(field) && Number(field) <= max ? Number(field) : null);
	const base = { ...DEFAULT_BUILDER, expression: text };
	if (hour === '*' && dom === '*' && dow === '*') {
		const every = step(minute);
		if (every !== null && MINUTE_STEPS.includes(every)) return { ...base, frequency: 'minutes', every };
	}
	const minute_value = number(minute, 59);
	if (minute_value === null) return custom;
	if (dom === '*' && dow === '*') {
		const every = step(hour);
		if (every !== null && HOUR_STEPS.includes(every)) return { ...base, frequency: 'hours', every, minute: minute_value };
	}
	const hour_value = number(hour, 23);
	if (hour_value === null) return custom;
	const time = `${pad(hour_value)}:${pad(minute_value)}`;
	if (dom === '*' && dow === '*') return { ...base, frequency: 'daily', time };
	if (dom === '*') {
		const days = expand_days(dow);
		return days ? { ...base, frequency: 'weekly', time, days: [...new Set(days)] } : custom;
	}
	const day = number(dom, 31);
	if (dow === '*' && day !== null && day >= 1) return { ...base, frequency: 'monthly', time, dayOfMonth: day };
	return custom;
};

// ---- Drafts ---------------------------------------------------------------------------------------------------------

export const empty_http = (health: boolean): CronHttpConfig => ({
	url: '',
	method: 'GET',
	headers: [],
	body: '',
	timeout: health ? 10 : 30,
	expectStatus: '2xx',
	keyword: '',
	keywordMode: 'contains',
	caseSensitive: false,
	followRedirects: true,
	insecureTls: false,
	...(health ? { maxMs: 0 } : {}),
});

export const empty_script = (code: string): CronScriptConfig => ({ code, timeout: 30, memoryMb: 64 });

export const new_draft = (kind: CronKind, timezone: string, default_script: string): CronDraft => ({
	name: '',
	kind,
	schedule: kind === 'health' ? '*/5 * * * *' : '0 9 * * *',
	timezone,
	enabled: true,
	config: kind === 'script' ? empty_script(default_script) : empty_http(kind === 'health'),
	catchUp: 'once',
	retries: kind === 'health' ? 1 : 0,
	retryDelay: 30,
	alert: true,
	alertAfter: kind === 'health' ? 2 : 1,
	pauseAfter: 0,
});

export const draft_from_job = (job: CronJob): CronDraft => ({
	id: job.id,
	name: job.name,
	kind: job.kind,
	schedule: job.schedule,
	timezone: job.timezone,
	enabled: job.enabled,
	config: structuredClone(job.config),
	catchUp: job.catchUp,
	retries: job.retries,
	retryDelay: job.retryDelay,
	alert: job.alert,
	alertAfter: job.alertAfter,
	pauseAfter: job.pauseAfter,
});

/** Switching type keeps what still applies (URL, headers, missed-run choice) and resets the rest. */
export const change_kind = (draft: CronDraft, kind: CronKind, default_script: string): CronDraft => {
	if (kind === draft.kind) return draft;
	// A health check cannot replay every missed run (an old check says nothing about now).
	const shared = { ...draft, kind, catchUp: kind === 'health' && draft.catchUp === 'all' ? 'once' : draft.catchUp } as const;
	if (kind === 'script') return { ...shared, config: 'code' in draft.config ? draft.config : empty_script(default_script) };
	const previous = 'url' in draft.config ? draft.config : null;
	const base = empty_http(kind === 'health');
	const method = kind === 'health' && previous && !['GET', 'HEAD'].includes(previous.method) ? 'GET' : (previous?.method ?? 'GET');
	return { ...shared, config: { ...base, ...(previous ? { url: previous.url, headers: previous.headers } : {}), method } };
};

export const is_http = (config: CronDraft['config']): config is CronHttpConfig => 'url' in config;

export const BODY_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'];
export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

export const CATCH_UP_OPTIONS: Array<{ value: CronDraft['catchUp']; label: string; hint: string }> = [
	{ value: 'once', label: 'Run once', hint: 'One catch-up run when YouNode is back, however many runs were missed.' },
	{ value: 'all', label: 'Run each', hint: 'Run every missed time (the latest 24), oldest first. ctx.scheduledFor says which.' },
	{ value: 'skip', label: 'Skip', hint: 'Record the missed runs and wait for the next scheduled time.' },
];

export type JobFilter = 'all' | 'failing' | 'paused';
export const filter_jobs = (jobs: CronJob[], filter: JobFilter): CronJob[] => {
	if (filter === 'failing') return jobs.filter((job) => job.consecutiveFailures > 0);
	if (filter === 'paused') return jobs.filter((job) => !job.enabled);
	return jobs;
};
