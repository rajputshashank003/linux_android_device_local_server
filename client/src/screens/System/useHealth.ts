import { useCallback, useEffect, useRef, useState } from 'react';
import { healthApi, type HealthSnapshot, type LiveState, type ReadyState } from '../../utils/api_request/health';
import type { ApiFailure } from '../../utils/api_request/utils';
import { errorMessage, percentOf, pushSample, type Sample } from './helpers';
import usePolling from './usePolling';

export const HEALTH_POLL_MS = 5000;

export type HealthHistory = { cpu: Sample[]; processCpu: Sample[]; memory: Sample[]; storage: Sample[] };
export type CheckResult<T> = { data: T | null; error: string };

const EMPTY_HISTORY: HealthHistory = { cpu: [], processCpu: [], memory: [], storage: [] };

async function settle<T>(request: Promise<T>): Promise<CheckResult<T>> {
	try {
		return { data: await request, error: '' };
	} catch (error) {
		// /api/health/ready answers 503 with a JSON body when degraded; keep that body.
		const payload = (error as ApiFailure).payload;
		return { data: payload && typeof payload === 'object' ? (payload as T) : null, error: errorMessage(error, 'Unavailable') };
	}
}

export default function useHealth() {
	const [snapshot, setSnapshot] = useState<HealthSnapshot | null>(null);
	const [live, setLive] = useState<CheckResult<LiveState>>({ data: null, error: '' });
	const [ready, setReady] = useState<CheckResult<ReadyState>>({ data: null, error: '' });
	const [history, setHistory] = useState<HealthHistory>(EMPTY_HISTORY);
	const [loading, setLoading] = useState(true);
	const [probing, setProbing] = useState(false);
	const [error, setError] = useState('');
	const [lastChecked, setLastChecked] = useState<number | null>(null);
	const sequence = useRef(0);
	const inFlight = useRef(false);

	const load = useCallback(async (probe = false) => {
		if (inFlight.current && !probe) return;
		const id = ++sequence.current;
		inFlight.current = true;
		if (probe) setProbing(true);
		try {
			const [next, liveResult, readyResult] = await Promise.all([
				healthApi.snapshot(probe),
				settle(healthApi.live()),
				settle(healthApi.ready()),
			]);
			if (id !== sequence.current) return;
			const at = Date.now();
			const resources = next.resources ?? {};
			setSnapshot(next);
			setLive(liveResult);
			setReady(readyResult);
			setError('');
			setLastChecked(at);
			setHistory((current) => ({
				cpu: pushSample(current.cpu, resources.systemCpuPercent, at),
				processCpu: pushSample(current.processCpu, resources.processCpuPercent, at),
				memory: pushSample(current.memory, percentOf(resources.memoryUsedBytes, resources.memoryTotalBytes), at),
				storage: pushSample(current.storage, resources.storage?.usedPercent, at),
			}));
		} catch (cause) {
			if (id === sequence.current) setError(errorMessage(cause, 'Health snapshot unavailable.'));
		} finally {
			if (id === sequence.current) {
				inFlight.current = false;
				setLoading(false);
				setProbing(false);
			}
		}
	}, []);

	useEffect(() => {
		void load();
	}, [load]);
	const poll = useCallback(() => void load(), [load]);
	usePolling(poll, HEALTH_POLL_MS, true);

	return {
		snapshot,
		live,
		ready,
		history,
		loading,
		probing,
		error,
		lastChecked,
		refresh: () => load(),
		probeOpenRouter: () => load(true),
	};
}

export type HealthValue = ReturnType<typeof useHealth>;
