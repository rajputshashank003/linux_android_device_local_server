import { useCallback, useEffect, useState } from 'react';
import { agentApi, type MemorySnapshot } from '../../utils/api_request/agent';
import usePolling from '../System/usePolling';

/** RAM metrics from `/api/agentic/metrics/memory`; keeps the last good snapshot when a refresh fails. */
export default function useMemoryMetrics(open: boolean) {
	const [snapshot, setSnapshot] = useState<MemorySnapshot | null>(null),
		[stale, setStale] = useState(false),
		[error, setError] = useState('');
	const refresh = useCallback(async () => {
		try {
			const next = await agentApi.memoryMetrics();
			if (!next?.system) throw new Error('Memory metrics response is invalid.');
			setSnapshot(next);
			setStale(false);
			setError('');
		} catch (cause) {
			setStale(true);
			const status = (cause as { status?: number } | null)?.status;
			setError(`Measurement unavailable${status ? ` (HTTP ${status})` : ''}`);
		}
	}, []);
	useEffect(() => {
		void refresh();
	}, [refresh]);
	usePolling(() => void refresh(), open ? 5000 : 20000, true);
	return { snapshot, stale, error, refresh };
}
