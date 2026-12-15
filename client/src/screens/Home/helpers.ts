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
