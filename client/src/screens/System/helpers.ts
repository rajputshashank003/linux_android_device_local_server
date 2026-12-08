export type Tone = 'ok' | 'warn' | 'bad' | 'idle';
export type Sample = { at: number; value: number };

const OK = new Set(['healthy', 'ready', 'alive', 'configured', 'running', 'ok']);
const WARN = new Set(['degraded', 'unconfigured', 'stopped', 'not_built', 'checking', 'idle']);

/** Maps a backend state string to a status tone used for dots and badges. */
export function stateTone(state: unknown): Tone {
	const value = typeof state === 'string' ? state.toLowerCase() : '';
	if (!value) return 'idle';
	if (OK.has(value)) return 'ok';
	if (WARN.has(value)) return 'warn';
	return 'bad';
}

export const TONE_BADGE: Record<Tone, string> = { ok: 'success', warn: 'warning', bad: 'danger', idle: 'plain' };

export const HISTORY_LIMIT = 36;

/** Appends a finite numeric sample, keeping the last `limit` points. Null/NaN samples are skipped. */
export function pushSample(list: Sample[], value: unknown, at: number, limit = HISTORY_LIMIT): Sample[] {
	if (typeof value !== 'number' || !Number.isFinite(value)) return list;
	return [...list, { at, value }].slice(-limit);
}

/** used/total as a 0–100 percentage, or null when either side is missing. */
export function percentOf(used: unknown, total: unknown): number | null {
	if (typeof used !== 'number' || typeof total !== 'number' || !Number.isFinite(used) || !total) return null;
	return Math.max(0, Math.min(100, (used * 100) / total));
}

/** SVG polyline points for a 0–100 series inside a width×height box. */
export function sparklinePoints(values: number[], width: number, height: number, pad = 2): string {
	if (values.length < 2) return '';
	const step = (width - pad * 2) / (values.length - 1);
	return values
		.map((value, index) => {
			const clamped = Math.max(0, Math.min(100, value));
			const x = pad + index * step;
			const y = height - pad - (clamped * (height - pad * 2)) / 100;
			return `${x.toFixed(1)},${y.toFixed(1)}`;
		})
		.join(' ');
}

/** "42.5%" or "—" for null. */
export function formatPercent(value: unknown, digits = 1): string {
	return typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(digits)}%` : '—';
}

export function errorMessage(error: unknown, fallback: string): string {
	return error instanceof Error && error.message ? error.message : fallback;
}
