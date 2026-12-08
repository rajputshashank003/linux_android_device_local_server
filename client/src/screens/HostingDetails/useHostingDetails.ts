import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { hostingApi, type Deployment } from '../../utils/api_request/hosting';
import type { ApiFailure } from '../../utils/api_request/utils';
import usePolling from '../System/usePolling';
import useDeploymentActions from '../HostingOverview/common/useDeploymentActions';
import { errorMessage, isSafeId, isTransitioning, POLL_INTERVAL_MS } from '../HostingOverview/common/helpers';

export type DetailsState = 'invalid' | 'loading' | 'ready' | 'notfound' | 'error';

const isNotFound = (error: unknown) => (error as ApiFailure | null)?.status === 404;

export default function useHostingDetails(id: string) {
	const navigate = useNavigate();
	const valid = isSafeId(id);
	const [app, setApp] = useState<Deployment | null>(null);
	const [state, setState] = useState<DetailsState>(valid ? 'loading' : 'invalid');
	const [error, setError] = useState('');
	const generation = useRef(0);
	const deleted = useRef(false);

	const refresh = useCallback(async () => {
		if (!valid || deleted.current) return;
		const current = ++generation.current;
		try {
			const result = await hostingApi.detail(id);
			if (current !== generation.current) return;
			if (result?.id !== id) throw Object.assign(new Error('Deployment not found.'), { status: 404 });
			setApp(result);
			setError('');
			setState('ready');
		} catch (cause) {
			if (current !== generation.current) return;
			if (isNotFound(cause)) {
				setApp(null);
				setState('notfound');
				return;
			}
			setError(errorMessage(cause, 'Deployment details could not be loaded.'));
			// Keep showing the last good snapshot; only an initial failure replaces the page.
			setState((previous) => (previous === 'ready' ? previous : 'error'));
		}
	}, [id, valid]);

	useEffect(() => {
		deleted.current = false;
		setApp(null);
		setState(valid ? 'loading' : 'invalid');
		void refresh();
		const ref = generation;
		return () => {
			ref.current += 1;
		};
	}, [refresh, valid]);

	const onDeleted = useCallback(() => {
		deleted.current = true;
		generation.current += 1;
		navigate('/host/existing', { replace: true });
	}, [navigate]);
	const actions = useDeploymentActions({ onSettled: refresh, onDeleted });

	const transitioning = Boolean(app && (isTransitioning(app) || app.job?.status === 'queued'));
	usePolling(() => void refresh(), POLL_INTERVAL_MS, transitioning);

	return { app, state, error, refresh, transitioning, busyAction: app ? actions.busy[app.id] : undefined, run: actions.run };
}

export type HostingDetailsModel = ReturnType<typeof useHostingDetails>;
