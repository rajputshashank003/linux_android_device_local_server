import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { hostingApi } from '../../utils/api_request/hosting';
export default function useHosting(view: string) {
	const requestGeneration = useRef(0);
	const [apps, setApps] = useState<Array<Record<string, unknown>>>([]),
		[status, setStatus] = useState<Record<string, unknown> | null>(null),
		[loading, setLoading] = useState(false),
		[error, setError] = useState('');
	const location = useLocation(),
		navigate = useNavigate(),
		params = useParams();
	const refresh = useCallback(async () => {
		const current = ++requestGeneration.current;
		setLoading(true);
		setError('');
		try {
			if (view === 'details') {
				if (!params.id || !/^[A-Za-z0-9_-]{1,64}$/.test(params.id)) throw new Error('This deployment ID is invalid.');
				const detail = await hostingApi.detail(params.id);
				if (current !== requestGeneration.current) return;
				setApps([detail as Record<string, unknown>]);
				setStatus(null);
			} else {
				const [a, s] = await Promise.all([hostingApi.list(), hostingApi.status()]);
				if (current !== requestGeneration.current) return;
				setApps(a.apps as Array<Record<string, unknown>>);
				setStatus(s);
			}
		} catch (e) {
			if (current === requestGeneration.current) setError(e instanceof Error ? e.message : 'Hosting data unavailable.');
		} finally {
			if (current === requestGeneration.current) setLoading(false);
		}
	}, [view, params.id]);
	useEffect(() => {
		const generationRef = requestGeneration;
		void refresh();
		return () => {
			generationRef.current++;
		};
	}, [refresh]);
	useEffect(() => {
		if (view !== 'overview' && view !== 'existing') return;
		const timer = window.setInterval(() => {
			if (
				location.pathname === window.location.pathname &&
				apps.some((a) => ['queued', 'pulling', 'starting', 'stopping'].includes(String(a.status)))
			)
				void refresh();
		}, 2500);
		return () => window.clearInterval(timer);
	}, [view, apps, refresh, location.pathname]);
	const deploy = useCallback(
		async (data: Record<string, unknown>) => {
			const source = data.deploymentType === 'node-source';
			const payload = { ...data };
			delete payload.deploymentType;
			const result = source ? await hostingApi.source(payload) : await hostingApi.create(payload);
			const id = String((result as Record<string, unknown>).id || '');
			if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error('The server did not return a valid deployment ID.');
			navigate(`/deployed/${id}`);
			return id;
		},
		[navigate],
	);
	const operate = useCallback(
		async (id: string, action: string, extra: Record<string, unknown> = {}) => {
			await hostingApi.action(id, action, extra);
			await refresh();
		},
		[refresh],
	);
	return useMemo(
		() => ({ view, apps, status, loading, error, refresh, deploy, operate }),
		[view, apps, status, loading, error, refresh, deploy, operate],
	);
}
