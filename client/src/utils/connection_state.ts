/**
 * App-wide connection health, fed by every API response (utils/api_request/utils.ts).
 *
 * Pollers read `poll_delay` so they back off together during an outage instead of hammering a server that is
 * restarting, and resume at once when it answers again or the browser comes back online. The header status pill
 * subscribes to it, so one calm indicator replaces error banners on every panel.
 */
export type ConnectionState = 'online' | 'offline' | 'unreachable';

/** Statuses that mean the request never reached a working server (proxy, tunnel or restart). */
export const UNREACHABLE_STATUSES = new Set([502, 503, 504, 520, 521, 522, 523, 524, 530]);
export const MAX_BACKOFF_MS = 60_000;
const BASE_BACKOFF_MS = 2_000;

let failures = 0;
let state: ConnectionState = typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online';
const listeners = new Set<() => void>();

const set_state = (next: ConnectionState): void => {
	if (next === state) return;
	state = next;
	for (const listener of listeners) listener();
};

export const connection_state = (): ConnectionState => state;

export const subscribe_connection = (listener: () => void): (() => void) => {
	listeners.add(listener);
	return () => listeners.delete(listener);
};

/** A response from the real server (any status that is not a proxy/restart status). */
export const report_success = (): void => {
	failures = 0;
	set_state(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online');
};

/** A request that failed before reaching the server: network error or a proxy/restart status. */
export const report_unreachable = (): void => {
	failures = Math.min(failures + 1, 16);
	set_state(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'unreachable');
};

/** Exponential backoff with ±20% jitter after consecutive failures; `interval` itself while healthy. */
export const poll_delay = (interval: number, random: () => number = Math.random): number => {
	if (!failures) return interval;
	const backoff = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** (failures - 1));
	return Math.round(Math.max(interval, backoff) * (0.8 + random() * 0.4));
};

/** For tests. */
export const reset_connection_state = (): void => {
	failures = 0;
	state = 'online';
};

if (typeof window !== 'undefined') {
	window.addEventListener('offline', () => set_state('offline'));
	window.addEventListener('online', () => {
		failures = 0;
		set_state('online');
	});
}
