import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { logsApi, type LogsResponse } from '../../utils/api_request/logs';
import { errorMessage } from './helpers';
import { buildLogRows, filterLogRows, logSources, type LogLevel } from './logHelpers';
import usePolling from './usePolling';

export const LOG_LIMIT = 500;
export const LOG_POLL_MS = 5000;

export default function useLogs() {
	const [data, setData] = useState<LogsResponse | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState('');
	const [level, setLevel] = useState<LogLevel | 'all'>('all');
	const [source, setSource] = useState('all');
	const [query, setQuery] = useState('');
	const [autoRefresh, setAutoRefresh] = useState(false);
	const [following, setFollowing] = useState(true);
	const [hidden, setHidden] = useState<Set<string>>(() => new Set());
	const [refreshedAt, setRefreshedAt] = useState<number | null>(null);
	const sequence = useRef(0);

	const load = useCallback(async () => {
		const id = ++sequence.current;
		setLoading(true);
		try {
			const next = await logsApi.list(LOG_LIMIT);
			if (id !== sequence.current) return;
			setData(next);
			setError('');
			setRefreshedAt(Date.now());
		} catch (cause) {
			if (id === sequence.current) setError(errorMessage(cause, 'Could not load logs.'));
		} finally {
			if (id === sequence.current) setLoading(false);
		}
	}, []);

	useEffect(() => {
		void load();
	}, [load]);
	// Scrolling up to read older lines pauses auto-refresh until the user returns to the tail.
	const poll = useCallback(() => void load(), [load]);
	usePolling(poll, LOG_POLL_MS, autoRefresh && following);

	const allRows = useMemo(() => buildLogRows(data), [data]);
	const sources = useMemo(() => logSources(data), [data]);
	const rows = useMemo(() => filterLogRows(allRows, { level, source, query, hidden }), [allRows, level, source, query, hidden]);
	const counts = useMemo(() => {
		const result: Record<string, number> = { all: 0, error: 0, warn: 0, info: 0, debug: 0 };
		for (const row of allRows) {
			if (hidden.has(row.id)) continue;
			result.all += 1;
			result[row.level] += 1;
		}
		return result;
	}, [allRows, hidden]);

	const clearView = useCallback(() => setHidden(new Set(allRows.map((row) => row.id))), [allRows]);
	const showAll = useCallback(() => setHidden(new Set()), []);

	return {
		data,
		rows,
		sources,
		counts,
		loading,
		error,
		refreshedAt,
		level,
		setLevel,
		source,
		setSource,
		query,
		setQuery,
		autoRefresh,
		setAutoRefresh,
		following,
		setFollowing,
		cleared: hidden.size > 0,
		clearView,
		showAll,
		refresh: load,
	};
}

export type LogsValue = ReturnType<typeof useLogs>;
