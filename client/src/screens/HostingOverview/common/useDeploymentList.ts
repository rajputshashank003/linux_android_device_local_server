import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { hostingApi, type Deployment, type HostingStatus } from '../../../utils/api_request/hosting';
import { errorMessage, isTransitioning, POLL_INTERVAL_MS } from './helpers';
import usePolling from '../../System/usePolling';

/** Deployments + runtime status with stale-response guard and polling while any app is transitioning. */
export default function useDeploymentList() {
	const generation = useRef(0);
	const [apps, setApps] = useState<Deployment[]>([]);
	const [status, setStatus] = useState<HostingStatus | null>(null);
	const [loaded, setLoaded] = useState(false);
	const [refreshing, setRefreshing] = useState(false);
	const [error, setError] = useState('');
	const [statusError, setStatusError] = useState('');

	const refresh = useCallback(async () => {
		const current = ++generation.current;
		setRefreshing(true);
		const [list, runtime] = await Promise.allSettled([hostingApi.list(), hostingApi.status()]);
		if (current !== generation.current) return;
		if (list.status === 'fulfilled') {
			setApps(Array.isArray(list.value.apps) ? list.value.apps : []);
			setError('');
		} else setError(errorMessage(list.reason, 'Deployments could not be loaded.'));
		if (runtime.status === 'fulfilled') {
			setStatus(runtime.value);
			setStatusError('');
		} else setStatusError(errorMessage(runtime.reason, 'Hosting runtime status is unavailable.'));
		setLoaded(true);
		setRefreshing(false);
	}, []);

	useEffect(() => {
		void refresh();
		const ref = generation;
		return () => {
			ref.current += 1;
		};
	}, [refresh]);

	const anyTransitioning = useMemo(() => apps.some(isTransitioning), [apps]);
	usePolling(() => void refresh(), POLL_INTERVAL_MS, anyTransitioning);

	return { apps, status, loaded, refreshing, error, statusError, refresh, anyTransitioning };
}

export type DeploymentList = ReturnType<typeof useDeploymentList>;
