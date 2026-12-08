import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useDialog } from '../../components/Dialog/DialogContext';
import {
	directHostingApi,
	type DirectHostingLogs,
	type DirectHostingResult,
	type DirectHostingStatus,
} from '../../utils/api_request/operations';
import { errorMessage } from './helpers';

export type DirectBusy = 'diagnose' | 'configure' | 'start' | 'stop' | 'restart' | 'dns-update' | 'dns-start' | 'dns-stop' | 'logs';
export type DirectMessage = { tone: 'success' | 'error'; text: string };

const HOSTNAME = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.){2,}[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

export function validateHostname(value: string): string | null {
	const host = value.trim().replace(/\.$/, '');
	if (!host) return 'Enter a hostname.';
	return HOSTNAME.test(host) ? null : 'Use a dedicated subdomain such as direct.example.com.';
}

export default function useDirectHosting() {
	const dialog = useDialog();
	const [status, setStatus] = useState<DirectHostingStatus | null>(null);
	const [loading, setLoading] = useState(true);
	const [statusError, setStatusError] = useState('');
	const [busy, setBusy] = useState<DirectBusy | null>(null);
	const [message, setMessage] = useState<DirectMessage | null>(null);
	const [diagnosis, setDiagnosis] = useState<DirectHostingStatus | null>(null);
	const [logs, setLogs] = useState<DirectHostingLogs | null>(null);
	const sequence = useRef(0);
	const hostname = status?.configuredHostname || '';

	const refreshStatus = useCallback(async () => {
		const id = ++sequence.current;
		try {
			const next = await directHostingApi.status();
			if (id !== sequence.current) return;
			setStatus(next);
			setStatusError('');
		} catch (cause) {
			if (id === sequence.current) setStatusError(errorMessage(cause, 'Direct Hosting status unavailable.'));
		} finally {
			if (id === sequence.current) setLoading(false);
		}
	}, []);

	useEffect(() => {
		void refreshStatus();
	}, [refreshStatus]);

	const run = useCallback(
		async (name: DirectBusy, request: () => Promise<DirectHostingResult>, success: string, refresh = true) => {
			setBusy(name);
			setMessage(null);
			try {
				const result = await request();
				const text = typeof result.message === 'string' && result.message ? result.message : success;
				setMessage({ tone: 'success', text });
				toast.success(text);
				return result;
			} catch (cause) {
				const text = errorMessage(cause, 'Direct Hosting action failed.');
				setMessage({ tone: 'error', text });
				toast.error(text);
				return null;
			} finally {
				// Refresh even after failures: a failed restart may have left Caddy stopped.
				if (refresh) await refreshStatus();
				setBusy(null);
			}
		},
		[refreshStatus],
	);

	const diagnose = useCallback(async () => {
		const result = await run('diagnose', directHostingApi.diagnose, 'Diagnostics completed.', false);
		if (result) {
			setDiagnosis(result as DirectHostingStatus);
			setMessage({ tone: 'success', text: String((result as DirectHostingStatus).classification || 'Diagnostics completed.') });
		}
	}, [run]);

	const configure = useCallback(async () => {
		const value = await dialog.prompt({
			title: 'Configure direct hostname',
			message: 'Saves a local Caddy configuration only. DNS and existing services are not changed.',
			label: 'Dedicated hostname',
			defaultValue: hostname,
			placeholder: 'direct.example.com',
			confirmLabel: 'Save hostname',
			validate: validateHostname,
		});
		if (value === null) return;
		await run('configure', () => directHostingApi.configure(value.trim()), 'Hostname saved.');
	}, [dialog, hostname, run]);

	const confirmHost = useCallback(
		async (title: string, text: string, confirmLabel: string) => {
			if (!hostname) {
				setMessage({ tone: 'error', text: 'Configure a hostname first.' });
				return null;
			}
			const ok = await dialog.confirm({ title, message: text, confirmLabel, danger: true, requireText: hostname });
			return ok ? hostname : null;
		},
		[dialog, hostname],
	);

	const start = useCallback(async () => {
		const host = await confirmHost(
			'Start the public proxy?',
			'Starts Caddy for this hostname. DNS and router forwarding must already be correct.',
			'Start proxy',
		);
		if (host) await run('start', () => directHostingApi.start(host), 'Proxy started.');
	}, [confirmHost, run]);

	const restart = useCallback(async () => {
		const host = await confirmHost(
			'Restart the public proxy?',
			'Caddy is stopped first, then started again after its checks pass. If a check fails, the public proxy stays down until you start it.',
			'Restart proxy',
		);
		if (host) await run('restart', () => directHostingApi.restart(host), 'Proxy restarted.');
	}, [confirmHost, run]);

	const stop = useCallback(async () => {
		const ok = await dialog.confirm({
			title: 'Stop the public proxy?',
			message: 'Public HTTPS access through this hostname stops until you start it again.',
			confirmLabel: 'Stop proxy',
			danger: true,
		});
		if (ok) await run('stop', directHostingApi.stop, 'Proxy stopped.');
	}, [dialog, run]);

	const dnsUpdate = useCallback(() => run('dns-update', directHostingApi.dnsUpdate, 'DNS record checked.'), [run]);
	const dnsStart = useCallback(() => run('dns-start', directHostingApi.dnsStart, 'DNS watcher started.'), [run]);
	const dnsStop = useCallback(() => run('dns-stop', directHostingApi.dnsStop, 'DNS watcher stopped.'), [run]);

	const loadLogs = useCallback(async () => {
		setBusy('logs');
		try {
			setLogs(await directHostingApi.logs());
		} catch (cause) {
			const text = errorMessage(cause, 'Could not load Direct Hosting logs.');
			setMessage({ tone: 'error', text });
			toast.error(text);
		} finally {
			setBusy(null);
		}
	}, []);

	return {
		status,
		loading,
		statusError,
		busy,
		message,
		diagnosis,
		logs,
		hostname,
		refreshStatus,
		diagnose,
		configure,
		start,
		restart,
		stop,
		dnsUpdate,
		dnsStart,
		dnsStop,
		loadLogs,
	};
}

export type DirectHostingValue = ReturnType<typeof useDirectHosting>;
