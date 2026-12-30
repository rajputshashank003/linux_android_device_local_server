import type { CronSummary } from '../../utils/api_request/cron';
import type { HealthSnapshot } from '../../utils/api_request/health';

export type Tone = 'ok' | 'warn' | 'bad' | 'idle';

/** Greeting for the local hour: night (0–4), morning (5–11), afternoon (12–16), evening (17–23). */
export const greeting_for = (hour: number): string => {
	if (hour < 5) return 'Working late';
	if (hour < 12) return 'Good morning';
	if (hour < 17) return 'Good afternoon';
	return 'Good evening';
};

const TONES: Record<string, Tone> = {
	ok: 'ok',
	healthy: 'ok',
	ready: 'ok',
	running: 'ok',
	connected: 'ok',
	loaded: 'ok',
	degraded: 'warn',
	warning: 'warn',
	starting: 'warn',
	loading: 'warn',
	down: 'bad',
	error: 'bad',
	failed: 'bad',
	unreachable: 'bad',
};

/** Maps any server state word to a colour tone; unknown or missing states are neutral, never alarming. */
export const tone_of = (state: unknown): Tone => (typeof state === 'string' ? (TONES[state.toLowerCase()] ?? 'idle') : 'idle');

/** "Up 3 d 4 h", "Up 12 min"; empty when unknown. */
export const uptime_label = (seconds: unknown): string => {
	if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return '';
	const days = Math.floor(seconds / 86400);
	const hours = Math.floor((seconds % 86400) / 3600);
	const minutes = Math.floor((seconds % 3600) / 60);
	if (days) return `Up ${days} d ${hours} h`;
	if (hours) return `Up ${hours} h ${minutes} min`;
	return `Up ${Math.max(1, minutes)} min`;
};

/** Percent of memory in use, rounded, or null when the server did not report it. */
export const memory_percent = (snapshot: HealthSnapshot | null): number | null => {
	const value = snapshot?.resources?.memoryAvailablePercent;
	return typeof value === 'number' && Number.isFinite(value) ? Math.round(100 - value) : null;
};

/** Storage percent in use, or null. */
export const storage_percent = (snapshot: HealthSnapshot | null): number | null => {
	const value = snapshot?.resources?.storage?.usedPercent;
	return typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : null;
};

export type Insight = {
	key: string;
	tone: Tone;
	title: string;
	text: string;
	action: { label: string; href: string };
};

type InsightSource = {
	health: HealthSnapshot | null;
	sessions: Array<{ state?: string }> | null;
	apps: Array<{ status?: string }> | null;
	/** Cron Jobs status (null: feature off or not loaded). */
	cron?: Pick<CronSummary, 'failing' | 'failingNames' | 'autoPaused'> | null;
};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * What deserves attention right now, read only from the live status the page already has (never guessed):
 * problems first, then idle things worth starting. Empty while nothing has loaded.
 */
export const insights_for = ({ health, sessions, apps, cron }: InsightSource): Insight[] => {
	const found: Insight[] = [];
	if (health) {
		const tunnel = tone_of(health.tunnel?.state);
		if (tunnel === 'bad' || tunnel === 'warn')
			found.push({
				key: 'tunnel',
				tone: tunnel,
				title: `Tunnel is ${health.tunnel?.state}`,
				text: 'Remote access may drop. The logs show why.',
				action: { label: 'Open logs', href: '/admin?section=logs' },
			});
		const memory = memory_percent(health);
		if (memory !== null && memory >= 85)
			found.push({
				key: 'memory',
				tone: memory >= 92 ? 'bad' : 'warn',
				title: `Memory is ${memory}% used`,
				text: 'A loaded model or a busy shell may be holding it.',
				action: { label: 'Open health', href: '/admin?section=health' },
			});
		const storage = storage_percent(health);
		if (storage !== null && storage >= 85)
			found.push({
				key: 'storage',
				tone: storage >= 95 ? 'bad' : 'warn',
				title: `Storage is ${storage}% full`,
				text: 'Large files and old uploads are the usual cause.',
				action: { label: 'Open files', href: '/admin' },
			});
	}
	// Only settled states: an app that is queued, pulling or starting is on its way, not in trouble.
	const failed = apps?.filter((app) => app.status === 'failed').length ?? 0;
	const stopped = apps?.filter((app) => app.status === 'stopped').length ?? 0;
	if (failed || stopped)
		found.push({
			key: 'apps',
			tone: failed ? 'bad' : 'warn',
			title: failed ? `${plural(failed, 'app', 'apps')} failed` : `${plural(stopped, 'app', 'apps')} stopped`,
			text: 'Start, restart or check the logs from Hosting.',
			action: { label: 'Open deployments', href: '/host/existing' },
		});
	if (cron?.failing)
		found.push({
			key: 'cron',
			tone: 'bad',
			title: `${plural(cron.failing, 'cron job', 'cron jobs')} failing`,
			text: `${cron.failingNames.join(', ')}${cron.failing > cron.failingNames.length ? ' and more' : ''}. The run history shows why.`,
			action: { label: 'Open cron jobs', href: '/admin?section=cron' },
		});
	else if (cron?.autoPaused)
		found.push({
			key: 'cron',
			tone: 'warn',
			title: `${plural(cron.autoPaused, 'cron job', 'cron jobs')} paused after failures`,
			text: 'Fix the job, then resume it.',
			action: { label: 'Open cron jobs', href: '/admin?section=cron' },
		});
	if (health && !health.model?.activeModel)
		found.push({
			key: 'model',
			tone: 'idle',
			title: 'Local model is off',
			text: 'Load it for private chat that never leaves this device.',
			action: { label: 'Open Agentic', href: '/agentic' },
		});
	if (sessions && !sessions.some((session) => session.state !== 'exited'))
		found.push({
			key: 'shell',
			tone: 'idle',
			title: 'No shells running',
			text: 'Shells keep running when you close the tab.',
			action: { label: 'Open a shell', href: '/dev' },
		});
	return found;
};

/** "1 link", "4 links". */
export const links_label = (count: number): string => plural(count, 'link', 'links');
