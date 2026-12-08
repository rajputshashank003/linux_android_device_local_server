import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { agenticApi, type ActivityEvent } from '../../utils/api_request/agent';
import usePolling from '../System/usePolling';
import { filterEvents, mergeEvents, type ActivityFilters } from './helpers';

export const ACTIVITY_IDLE_MS = 6000;
export const ACTIVITY_BUSY_MS = 900;

type Connection = { state: 'connecting' | 'connected' | 'error'; message: string };

const connectionError = (error: unknown): string => {
	const status = (error as { status?: number } | null)?.status;
	if (status === 404) return 'Activity endpoint returned HTTP 404. Restart MyForever to load the updated backend route.';
	if (status === 401) return 'Activity endpoint authentication failed (HTTP 401). Sign in again.';
	if (status === 503) return 'Activity service returned HTTP 503. Check the server log.';
	return `Activity connection failed${status ? ` (HTTP ${status})` : ''}`;
};

/**
 * Live agent activity (legacy pollAgentActivity): always polls — every 6 s when idle, 0.9 s while a
 * request runs — and pauses while the tab is hidden.
 */
export default function useActivity(owner: string, conversationId: string, busySince: number | null, requestId: string) {
	const [events, setEvents] = useState<ActivityEvent[]>([]),
		[connection, setConnection] = useState<Connection>({ state: 'connecting', message: 'Connecting to activity…' }),
		[retained, setRetained] = useState<number | null>(null),
		[view, setView] = useState<'overview' | 'logs'>('overview'),
		[filters, setFilters] = useState<ActivityFilters>({ level: 'all', category: 'all', query: '' }),
		[now, setNow] = useState(() => Date.now());
	const cursor = useRef(0),
		inFlight = useRef(false);

	const poll = useCallback(async () => {
		if (inFlight.current) return;
		inFlight.current = true;
		try {
			const page = await agenticApi.activity(owner, cursor.current);
			if (!Array.isArray(page.events)) throw new Error('Unexpected activity response.');
			cursor.current = Math.max(cursor.current, Number(page.cursor) || 0);
			setEvents((current) => mergeEvents(current, page.events));
			setRetained(page.retained ?? null);
			setConnection({ state: 'connected', message: 'Connected' });
		} catch (error) {
			setConnection({ state: 'error', message: connectionError(error) });
		} finally {
			inFlight.current = false;
		}
	}, [owner]);

	useEffect(() => {
		void poll();
	}, [poll]);
	const busy = busySince !== null;
	usePolling(() => void poll(), busy ? ACTIVITY_BUSY_MS : ACTIVITY_IDLE_MS, true);

	// Elapsed timer while a request runs.
	useEffect(() => {
		if (!busy) return;
		setNow(Date.now());
		const timer = window.setInterval(() => setNow(Date.now()), 1000);
		return () => window.clearInterval(timer);
	}, [busy]);

	const relevant = useMemo(
		() => (conversationId ? events.filter((event) => event.conversationId === conversationId) : events),
		[events, conversationId],
	);
	const overview = useMemo(() => {
		const latest = requestId || [...relevant].reverse().find((event) => event.requestId)?.requestId || '';
		return relevant.filter((event) => event.overview && (!latest || event.requestId === latest));
	}, [relevant, requestId]);
	const visible = useMemo(() => filterEvents(relevant, filters), [relevant, filters]);
	const latest = relevant[relevant.length - 1];
	const current = requestId ? [...events].reverse().find((event) => event.requestId === requestId) : undefined;
	const elapsed = busySince === null ? null : Math.max(0, Math.floor((now - busySince) / 1000));
	const clear = useCallback(() => setEvents([]), []);

	return {
		events: relevant,
		current,
		overview,
		visible,
		latest,
		connection,
		retained,
		view,
		setView,
		filters,
		setFilters,
		elapsed,
		poll,
		clear,
	};
}
