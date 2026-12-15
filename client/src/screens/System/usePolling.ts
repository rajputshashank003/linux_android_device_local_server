import { useEffect, useRef } from 'react';
import { poll_delay, subscribe_connection, connection_state } from '../../utils/connection_state';

/**
 * Calls `tick` about every `intervalMs` while `enabled` and the page is visible.
 * - Hidden tabs pause polling; becoming visible again ticks at once.
 * - While the server is unreachable every poller backs off together (exponential, jittered, up to 60 s) and ticks
 *   at once when the connection recovers, so an outage never turns into a request storm.
 */
export default function usePolling(tick: () => void, intervalMs: number, enabled: boolean): void {
	const latest = useRef(tick);
	latest.current = tick;
	useEffect(() => {
		if (!enabled) return undefined;
		let timer: number | undefined;
		let last_state = connection_state();
		const stop = () => {
			if (timer !== undefined) window.clearTimeout(timer);
			timer = undefined;
		};
		const schedule = () => {
			stop();
			timer = window.setTimeout(run, poll_delay(intervalMs));
		};
		const run = () => {
			latest.current();
			schedule();
		};
		const on_visibility = () => {
			if (document.visibilityState === 'hidden') stop();
			else run();
		};
		const on_connection = () => {
			const next = connection_state();
			const recovered = next === 'online' && last_state !== 'online';
			last_state = next;
			if (recovered && document.visibilityState !== 'hidden') run();
		};
		if (document.visibilityState !== 'hidden') schedule();
		document.addEventListener('visibilitychange', on_visibility);
		const unsubscribe = subscribe_connection(on_connection);
		return () => {
			stop();
			unsubscribe();
			document.removeEventListener('visibilitychange', on_visibility);
		};
	}, [intervalMs, enabled]);
}
