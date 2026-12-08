import { useCallback, useEffect, useRef, useState } from 'react';
import { hostingApi } from '../../utils/api_request/hosting';
import usePolling from '../System/usePolling';
import { errorMessage } from '../HostingOverview/common/helpers';

export const LOG_POLL_MS = 3000;

/** Application log tail for one deployment; loads when `active`, optional auto-refresh. */
export default function useDeploymentLogs(id: string, active: boolean) {
	const [text, setText] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState('');
	const [autoRefresh, setAutoRefresh] = useState(false);
	const generation = useRef(0);

	const load = useCallback(async () => {
		const current = ++generation.current;
		setLoading(true);
		try {
			const result = await hostingApi.logs(id);
			if (current !== generation.current) return;
			setText(typeof result?.logs === 'string' ? result.logs : '');
			setError('');
		} catch (cause) {
			if (current === generation.current) setError(errorMessage(cause, 'Application logs could not be loaded.'));
		} finally {
			if (current === generation.current) setLoading(false);
		}
	}, [id]);

	useEffect(() => {
		if (active) void load();
		const ref = generation;
		return () => {
			ref.current += 1;
		};
	}, [active, load]);

	usePolling(() => void load(), LOG_POLL_MS, active && autoRefresh);

	return { text, loading, error, autoRefresh, setAutoRefresh, load };
}
