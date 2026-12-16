import { useCallback, useEffect, useRef } from 'react';

/**
 * An AbortSignal that aborts when the component unmounts, for requests that should stop with the page (job polling).
 * The getter returns the live signal: React's development double mount gets a fresh one.
 */
export default function useUnmountSignal(): () => AbortSignal {
	const controller = useRef(new AbortController());
	useEffect(() => {
		if (controller.current.signal.aborted) controller.current = new AbortController();
		const current = controller.current;
		return () => current.abort();
	}, []);
	return useCallback(() => controller.current.signal, []);
}

/** True for the error a request throws when its signal aborted (nothing to show: the page is gone). */
export const is_abort = (error: unknown): boolean => error instanceof Error && error.name === 'AbortError';
