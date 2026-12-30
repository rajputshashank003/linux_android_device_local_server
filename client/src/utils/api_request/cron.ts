import { apiJob, apiRequest } from './utils';

export type CronKind = 'http' | 'health' | 'script';
export type CronRunStatus = 'queued' | 'running' | 'success' | 'failed' | 'timeout' | 'skipped' | 'interrupted';
export type CronTrigger = 'schedule' | 'manual' | 'catch-up' | 'missed' | 'test';
export type CronCatchUp = 'skip' | 'once' | 'all';
export type CronHeader = { name: string; value: string; secret?: boolean };

export type CronHttpConfig = {
	url: string;
	method: string;
	headers: CronHeader[];
	body: string;
	timeout: number;
	expectStatus: string;
	keyword: string;
	keywordMode: 'contains' | 'absent';
	caseSensitive: boolean;
	followRedirects: boolean;
	insecureTls: boolean;
	/** Health checks only: fail when slower (0 = no limit). */
	maxMs?: number;
};
export type CronScriptConfig = { code: string; timeout: number; memoryMb: number };
export type CronConfig = CronHttpConfig | CronScriptConfig;

export type CronRecentRun = { id: number; status: CronRunStatus; startedAt: string | null; durationMs: number | null };
export type CronStats = {
	uptime24h: number | null;
	uptime7d: number | null;
	averageMs: number | null;
	runs: number;
	successes: number;
	failures: number;
};

export type CronJob = {
	id: number;
	name: string;
	kind: CronKind;
	schedule: string;
	description: string;
	timezone: string;
	/** Secret-looking header values come back as MASK and are kept when sent back unchanged. */
	config: CronConfig;
	target: string;
	enabled: boolean;
	catchUp: CronCatchUp;
	retries: number;
	retryDelay: number;
	alert: boolean;
	alertAfter: number;
	pauseAfter: number;
	pausedReason: string;
	nextRunAt: string | null;
	lastRunAt: string | null;
	lastStatus: '' | CronRunStatus;
	consecutiveFailures: number;
	healthState: '' | 'up' | 'down';
	stateChangedAt: string | null;
	createdAt: string | null;
	updatedAt: string | null;
	deletedAt: string | null;
	running: boolean;
	/** A run is waiting in the queue. */
	queued: boolean;
	recent: CronRecentRun[];
	stats?: CronStats;
	upcoming?: string[];
};

export type CronRun = {
	id: number;
	jobId: number;
	trigger: CronTrigger;
	status: CronRunStatus;
	scheduledFor: string | null;
	queuedAt: string | null;
	/** Null while the run waits in the queue. */
	startedAt: string | null;
	finishedAt: string | null;
	attempts: number;
	durationMs: number | null;
	httpStatus: number | null;
	summary: string;
	output?: string;
	error?: string;
};

export type CronNode = { available: boolean; version: string | null; sandbox: string | null; networkFlag: boolean; message: string };
export type CronAlerts = { configured: boolean; enabled: boolean; format: 'json' | 'text'; host: string };
export type CronScheduler = 'stopped' | 'waiting' | 'running' | 'disabled';

export type CronQueueItem = {
	runId: number;
	jobId: number;
	name: string;
	kind: CronKind;
	trigger: CronTrigger;
	queuedAt: string | null;
	startedAt: string | null;
	scheduledFor: string | null;
	position: number | null;
};
export type CronQueue = {
	running: CronQueueItem[];
	/** The first 50 waiting runs, in the order the workers take them. */
	queued: CronQueueItem[];
	queuedCount: number;
	waitingForMemory: boolean;
	/** Catch-up runs are held until then after YouNode starts. */
	catchUpAfter: string | null;
};
/** The latest time the scheduler found missed runs (YouNode was down or the device slept). */
export type CronCatchUpReport = { at: string; jobs: number; missed: number; queued: number; startsAt: string };

export type CronOverview = {
	jobs: CronJob[];
	deletedCount: number;
	scheduler: CronScheduler;
	node: CronNode;
	alerts: CronAlerts;
	history: { runs: number; bytes: number };
	serverTimezone: string;
	queue: CronQueue;
	catchUp: CronCatchUpReport | null;
	limits: {
		jobs: number;
		workers: number;
		scripts: number;
		queue: number;
		catchUpRuns: number;
		startupDelaySeconds: number;
		graceSeconds: number;
		codeBytes: number;
		bodyBytes: number;
		headers: number;
	};
	defaultScript: string;
};

export type CronSummary = {
	jobs: number;
	enabled: number;
	failing: number;
	failingNames: string[];
	autoPaused: number;
	running: number;
	queued: number;
	nextRun: { id: number; name: string; at: string | null } | null;
	scheduler: CronScheduler;
};

export type CronPreview = { valid: boolean; error: string; description: string; expression?: string; next: string[] };
export type CronTestResult = {
	status: CronRunStatus;
	httpStatus: number | null;
	durationMs: number | null;
	summary: string;
	output: string;
	error: string;
};

/** What the editor sends: everything but server-owned state. `id` lets a test run reuse saved secret headers. */
export type CronDraft = {
	id?: number;
	name: string;
	kind: CronKind;
	schedule: string;
	timezone: string;
	enabled: boolean;
	config: CronConfig;
	catchUp: CronCatchUp;
	retries: number;
	retryDelay: number;
	alert: boolean;
	alertAfter: number;
	pauseAfter: number;
};

/** The server's stand-in for a saved secret header value or webhook URL: sending it back keeps the saved value. */
export const CRON_MASK = '••••••';

const job_path = (id: number) => `/api/cron/jobs/${encodeURIComponent(String(id))}`;

export const cronApi = {
	overview: (refreshNode = false) => apiRequest<CronOverview>(`/api/cron${refreshNode ? '?refreshNode=1' : ''}`),
	summary: () => apiRequest<CronSummary>('/api/cron/summary'),
	deleted: () => apiRequest<{ jobs: CronJob[] }>('/api/cron/deleted'),
	timezones: () => apiRequest<{ timezones: string[]; server: string }>('/api/cron/timezones'),
	preview: (schedule: string, timezone: string, count = 5) =>
		apiRequest<CronPreview>(`/api/cron/preview?${new URLSearchParams({ schedule, timezone, count: String(count) }).toString()}`),
	job: (id: number) => apiRequest<CronJob>(job_path(id)),
	runs: (id: number, params: { before?: number; limit?: number; status?: 'all' | 'failed' | 'success' } = {}) => {
		const query = new URLSearchParams();
		if (params.before) query.set('before', String(params.before));
		if (params.limit) query.set('limit', String(params.limit));
		if (params.status && params.status !== 'all') query.set('status', params.status);
		const text = query.toString();
		return apiRequest<{ runs: CronRun[]; hasMore: boolean }>(`${job_path(id)}/runs${text ? `?${text}` : ''}`);
	},
	run: (id: number) => apiRequest<CronRun>(`/api/cron/runs/${encodeURIComponent(String(id))}`),
	queue: () => apiRequest<CronQueue>('/api/cron/queue'),
	/** Takes a waiting run out of the queue (kept in the history as skipped). */
	cancelRun: (id: number) => apiRequest<CronRun>(`/api/cron/runs/${encodeURIComponent(String(id))}/cancel`, { method: 'POST', data: {} }),
	create: (draft: CronDraft) => apiRequest<CronJob>('/api/cron/jobs', { method: 'POST', data: draft }),
	update: (id: number, draft: CronDraft) => apiRequest<CronJob>(job_path(id), { method: 'PUT', data: draft }),
	remove: (id: number) => apiRequest<{ deleted: boolean; historyKept: boolean }>(job_path(id), { method: 'DELETE' }),
	runNow: (id: number) => apiRequest<{ runId: number }>(`${job_path(id)}/run`, { method: 'POST', data: {} }),
	setState: (id: number, action: 'pause' | 'resume' | 'restore') =>
		apiRequest<CronJob>(`${job_path(id)}/${action}`, { method: 'POST', data: {} }),
	/** Runs a draft once (up to two minutes) as a background job; nothing is stored. */
	test: (draft: CronDraft, signal?: AbortSignal) =>
		apiJob<CronTestResult>('/api/cron/test', draft as unknown as Record<string, unknown>, signal),
	saveAlerts: (settings: { url?: string; format: 'json' | 'text'; enabled: boolean }) =>
		apiRequest<CronAlerts>('/api/cron/alerts', { method: 'PUT', data: settings }),
	testAlert: () => apiRequest<{ ok: boolean; message: string }>('/api/cron/alerts/test', { method: 'POST', data: {} }),
};
