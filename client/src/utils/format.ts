const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

/** 1536 → "1.5 KB". Null/invalid → "—". */
export function formatBytes(value: unknown): string {
	const bytes = typeof value === 'number' ? value : Number(value);
	if (value === null || value === undefined || value === '' || !Number.isFinite(bytes) || bytes < 0) return '—';
	let size = bytes;
	let unit = 0;
	while (size >= 1024 && unit < UNITS.length - 1) {
		size /= 1024;
		unit += 1;
	}
	return `${unit === 0 ? size : size.toFixed(size < 10 ? 1 : 0)} ${UNITS[unit]}`;
}

function toDate(value: unknown): Date | null {
	if (value === null || value === undefined || value === '') return null;
	const date = typeof value === 'number' ? new Date(value < 1e12 ? value * 1000 : value) : new Date(String(value));
	return Number.isNaN(date.getTime()) ? null : date;
}

/** Locale date + time, e.g. "8 Dec 2026, 16:55". Accepts ISO strings or epoch seconds/ms. */
export function formatDateTime(value: unknown): string {
	const date = toDate(value);
	return date
		? date.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
		: '—';
}

/** "just now", "5 min ago", "3 h ago", "2 d ago", else a date. */
export function formatRelative(value: unknown, now: number = Date.now()): string {
	const date = toDate(value);
	if (!date) return '—';
	const seconds = Math.round((now - date.getTime()) / 1000);
	if (seconds < 45) return 'just now';
	if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
	if (seconds < 86400) return `${Math.round(seconds / 3600)} h ago`;
	if (seconds < 86400 * 7) return `${Math.round(seconds / 86400)} d ago`;
	return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** 3725 → "1h 2m". */
export function formatDuration(totalSeconds: unknown): string {
	const seconds = Number(totalSeconds);
	if (!Number.isFinite(seconds) || seconds < 0) return '—';
	const h = Math.floor(seconds / 3600);
	const m = Math.floor((seconds % 3600) / 60);
	const s = Math.floor(seconds % 60);
	return h ? `${h}h ${m}m` : m ? `${m}m ${s}s` : `${s}s`;
}
