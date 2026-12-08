import { useEffect, useRef } from 'react';

/**
 * Calls `tick` every `intervalMs` while `enabled` and the page is visible.
 * Hidden tabs pause polling; becoming visible again triggers an immediate tick.
 */
export default function usePolling(tick: () => void, intervalMs: number, enabled: boolean): void {
	const latest = useRef(tick);
	latest.current = tick;
	useEffect(() => {
		if (!enabled) return undefined;
		let timer: number | undefined;
		const start = () => {
			if (timer === undefined) timer = window.setInterval(() => latest.current(), intervalMs);
		};
		const stop = () => {
			if (timer !== undefined) window.clearInterval(timer);
			timer = undefined;
		};
		const onVisibility = () => {
			if (document.visibilityState === 'hidden') stop();
			else {
				latest.current();
				start();
			}
		};
		if (document.visibilityState !== 'hidden') start();
		document.addEventListener('visibilitychange', onVisibility);
		return () => {
			stop();
			document.removeEventListener('visibilitychange', onVisibility);
		};
	}, [intervalMs, enabled]);
}
