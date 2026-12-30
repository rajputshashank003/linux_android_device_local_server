import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DialogProvider } from '../../components/Dialog/DialogContext';
import type { CronJob, CronOverview } from '../../utils/api_request/cron';
import CronJobs from './CronJobs';

const api = vi.hoisted(() => ({
	overview: vi.fn(),
	deleted: vi.fn(),
	timezones: vi.fn(),
	preview: vi.fn(),
	job: vi.fn(),
	runs: vi.fn(),
	runNow: vi.fn(),
	setState: vi.fn(),
	cancelRun: vi.fn(),
	create: vi.fn(),
	update: vi.fn(),
	remove: vi.fn(),
	test: vi.fn(),
	run: vi.fn(),
	saveAlerts: vi.fn(),
	testAlert: vi.fn(),
}));
vi.mock('../../utils/api_request/cron', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../utils/api_request/cron')>()),
	cronApi: api,
}));

const job = (extra: Partial<CronJob> = {}): CronJob => ({
	id: 7,
	name: 'Website up',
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
	retries: 1,
	retryDelay: 30,
	alert: true,
	alertAfter: 2,
	pauseAfter: 0,
	pausedReason: '',
	nextRunAt: new Date(Date.now() + 120_000).toISOString(),
	lastRunAt: null,
	lastStatus: 'success',
	consecutiveFailures: 0,
	healthState: 'up',
	stateChangedAt: null,
	createdAt: null,
	updatedAt: null,
	deletedAt: null,
	running: false,
	queued: false,
	recent: [{ id: 1, status: 'success', startedAt: new Date().toISOString(), durationMs: 120 }],
	...extra,
});

const overview = (extra: Partial<CronOverview> = {}): CronOverview => ({
	jobs: [],
	deletedCount: 0,
	scheduler: 'running',
	node: { available: true, version: 'v22.0.0', sandbox: '--permission', networkFlag: false, message: '' },
	alerts: { configured: false, enabled: true, format: 'json', host: '' },
	history: { runs: 0, bytes: 0 },
	serverTimezone: 'UTC',
	queue: { running: [], queued: [], queuedCount: 0, waitingForMemory: false, catchUpAfter: null },
	catchUp: null,
	limits: {
		jobs: 50,
		workers: 2,
		scripts: 1,
		queue: 200,
		catchUpRuns: 24,
		startupDelaySeconds: 20,
		graceSeconds: 120,
		codeBytes: 65536,
		bodyBytes: 65536,
		headers: 30,
	},
	defaultScript: 'return 1',
	...extra,
});

const view = () =>
	render(
		<DialogProvider>
			<CronJobs />
		</DialogProvider>,
	);

beforeEach(() => {
	Object.values(api).forEach((mock) => mock.mockReset());
	api.timezones.mockResolvedValue({ timezones: ['UTC', 'Asia/Kolkata'], server: 'UTC' });
	api.preview.mockResolvedValue({ valid: true, error: '', description: 'At 09:00 every day', next: [] });
	api.runNow.mockResolvedValue({ runId: 9 });
});

describe('CronJobs', () => {
	it('offers starter templates when there are no jobs, and opens the editor', async () => {
		api.overview.mockResolvedValue(overview());
		view();
		expect(await screen.findByText('Put this device to work while you sleep')).toBeTruthy();
		await userEvent.click(screen.getByRole('button', { name: /Watch a website/ }));
		const dialog = await screen.findByRole('dialog');
		expect(
			within(dialog)
				.getByRole('radio', { name: /Health check/ })
				.getAttribute('aria-checked'),
		).toBe('true');
		// A health check cannot replay every missed run.
		expect((within(dialog).getByRole('radio', { name: 'Run each' }) as HTMLButtonElement).disabled).toBe(true);
		expect(within(dialog).getByRole('radio', { name: 'Run once' }).getAttribute('aria-checked')).toBe('true');
	});

	it('lists jobs, runs one now and shows the queue and the catch-up report', async () => {
		const queued = job({ id: 8, name: 'Nightly backup', kind: 'http', target: 'POST https://backup.local', queued: true });
		api.overview.mockResolvedValue(
			overview({
				jobs: [job(), queued],
				history: { runs: 42, bytes: 2048 },
				queue: {
					running: [
						{
							runId: 5,
							jobId: 7,
							name: 'Website up',
							kind: 'health',
							trigger: 'schedule',
							queuedAt: null,
							startedAt: null,
							scheduledFor: null,
							position: null,
						},
					],
					queued: [
						{
							runId: 6,
							jobId: 8,
							name: 'Nightly backup',
							kind: 'http',
							trigger: 'catch-up',
							queuedAt: null,
							startedAt: null,
							scheduledFor: null,
							position: 1,
						},
					],
					queuedCount: 1,
					waitingForMemory: false,
					catchUpAfter: null,
				},
				catchUp: { at: new Date().toISOString(), jobs: 2, missed: 31, queued: 1, startsAt: new Date().toISOString() },
			}),
		);
		view();
		expect(await screen.findByText('Website up')).toBeTruthy();
		expect(screen.getByText(/42 runs kept/)).toBeTruthy();
		expect(screen.getByText(/missed 31 runs/)).toBeTruthy();
		expect(screen.getByText('Queued')).toBeTruthy();
		await userEvent.click(screen.getByRole('button', { name: 'Run Website up now' }));
		await waitFor(() => expect(api.runNow).toHaveBeenCalledWith(7));
		expect((screen.getByRole('button', { name: 'Run Nightly backup now' }) as HTMLButtonElement).disabled).toBe(true);
		await userEvent.click(screen.getByRole('button', { name: /^Queue/ }));
		api.cancelRun.mockResolvedValue({});
		await userEvent.click(screen.getByRole('button', { name: 'Remove Nightly backup from the queue' }));
		await waitFor(() => expect(api.cancelRun).toHaveBeenCalledWith(6));
	});

	it('says when scheduling is off', async () => {
		api.overview.mockResolvedValue(overview({ scheduler: 'disabled', jobs: [job()] }));
		view();
		expect(await screen.findByText(/Scheduling is turned off/)).toBeTruthy();
	});
});
