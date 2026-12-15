import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import { useDialog } from '../../components/Dialog/DialogContext';
import { agentApi, type LoadDiagnostics, type LocalStatus, type OptimizationResult } from '../../utils/api_request/agent';
import { errorText, loadDiagnostics, modelLoadStageText, type AgentModel } from './helpers';

export type LocalAction = 'download' | 'activate' | 'unload' | 'delete' | 'optimize' | 'logs';
export type Recovery = { model: string; message: string; diagnostics: LoadDiagnostics | null };

const LOAD_POLL_MS = 900;
const DOWNLOAD_POLL_MS = 1200;
const LOG_TAIL_MS = 2500;

/** Local llama.cpp model lifecycle shared by Agent and Agentic Chat. Every state shown comes from backend responses. */
export default function useLocalModel(
	model: string,
	models: AgentModel[],
	local: LocalStatus | null,
	setLocal: (value: LocalStatus) => void,
) {
	const [pending, setPending] = useState<LocalAction | null>(null),
		[loadText, setLoadText] = useState(''),
		[logTail, setLogTail] = useState(''),
		[recovery, setRecovery] = useState<Recovery | null>(null),
		[optimization, setOptimization] = useState<OptimizationResult | null>(null),
		[logs, setLogs] = useState<string[] | null>(null);
	const dialog = useDialog();
	const alive = useRef(true),
		loadGeneration = useRef(0),
		wasDownloading = useRef(false);
	const spec = models.find((entry) => entry.id === model && entry.provider === 'local');
	const name = spec?.label || model || 'the selected model';

	useEffect(() => {
		const generation = loadGeneration;
		alive.current = true;
		return () => {
			alive.current = false;
			// Invalidate any running load poll; this is a counter, not a DOM ref.
			generation.current++;
		};
	}, []);

	const refresh = useCallback(
		async (target = model) => {
			const next = await agentApi.localStatus(target);
			if (alive.current) setLocal(next);
			return next;
		},
		[model, setLocal],
	);

	// Real download progress: poll only while the backend reports a running download.
	// A failed status read leaves `local` unchanged, so bump a counter to keep polling instead of freezing the progress.
	const downloading = Boolean(local?.download?.running);
	const [downloadRetry, setDownloadRetry] = useState(0);
	useEffect(() => {
		if (downloading) {
			wasDownloading.current = true;
			const timer = window.setTimeout(
				() =>
					void refresh().catch(() => {
						if (alive.current) setDownloadRetry((count) => count + 1);
					}),
				DOWNLOAD_POLL_MS,
			);
			return () => window.clearTimeout(timer);
		}
		if (wasDownloading.current) {
			wasDownloading.current = false;
			if (local?.download?.error) toast.error(`Download failed: ${local.download.error}`);
			else if (local?.download?.done) toast.success('Model downloaded and verified.');
		}
	}, [downloading, local, refresh, downloadRetry]);

	const pollLoad = useCallback(
		async (target: string, generation: number, lastLog: number) => {
			if (!alive.current || generation !== loadGeneration.current) return;
			let nextLog = lastLog;
			try {
				const status = await agentApi.localStatus(target);
				if (!alive.current || generation !== loadGeneration.current) return;
				setLocal(status);
				const state = status.loadState ?? {};
				const label = status.models?.find((entry) => entry.id === target)?.name || target;
				setLoadText(
					state.loading && state.model === target
						? modelLoadStageText(state.stage, label, status.availableMemoryMb)
						: `Waiting for the backend to begin loading ${label}`,
				);
				if (Date.now() - lastLog > LOG_TAIL_MS) {
					nextLog = Date.now();
					const tail = await agentApi.localLogs().catch(() => ({ lines: [] as string[] }));
					if (alive.current && generation === loadGeneration.current && tail.lines?.length)
						setLogTail(tail.lines[tail.lines.length - 1].slice(0, 240));
				}
			} catch {
				if (alive.current && generation === loadGeneration.current) setLoadText('Checking backend load status…');
			}
			if (alive.current && generation === loadGeneration.current)
				window.setTimeout(() => void pollLoad(target, generation, nextLog), LOAD_POLL_MS);
		},
		[setLocal],
	);

	/** Loads the chosen model; resolves true when it ended up ready to answer (the load toast reports the outcome). */
	const activate = useCallback(async (): Promise<boolean> => {
		if (!model) return false;
		let ready = false;
		const generation = ++loadGeneration.current;
		setPending('activate');
		setRecovery(null);
		setLogTail('');
		setLoadText(`Preparing ${name}…`);
		void pollLoad(model, generation, 0);
		try {
			await agentApi.localAction('models/activate', { model });
			loadGeneration.current++;
			const status = await refresh();
			ready = Boolean(status.inferenceReady && status.activeModel === model);
			if (ready) toast.success(`${name} is ready.`, { id: 'model-ready' });
		} catch (error) {
			loadGeneration.current++;
			const status = await refresh().catch(() => local);
			ready = Boolean(status?.inferenceReady && status.activeModel === model);
			if (!ready) {
				const message = errorText(error, 'The model could not be loaded.');
				setRecovery({ model, message, diagnostics: loadDiagnostics(error, status) });
				toast.error(`Could not load ${name}.`);
			}
		} finally {
			if (alive.current) {
				setPending(null);
				setLoadText('');
				setLogTail('');
			}
		}
		return ready;
	}, [model, name, pollLoad, refresh, local]);

	const run = useCallback(
		async (action: LocalAction, request: () => Promise<unknown>, success: string, failure: string) => {
			setPending(action);
			try {
				await request();
				await refresh();
				toast.success(success);
				return true;
			} catch (error) {
				toast.error(errorText(error, failure));
				await refresh().catch(() => undefined);
				return false;
			} finally {
				if (alive.current) setPending(null);
			}
		},
		[refresh],
	);

	const download = useCallback(async () => {
		if (!model) return;
		const ok = await dialog.confirm({
			title: `Download ${name}?`,
			message: `${spec?.meta ? `${spec.meta}. ` : ''}The file comes from its verified source and is checked with SHA-256 before use.`,
			confirmLabel: 'Download',
		});
		if (!ok) return;
		await run('download', () => agentApi.localAction('models/download', { model }), 'Download started.', 'Download could not start.');
	}, [dialog, model, name, run, spec]);

	const unload = useCallback(
		() =>
			run('unload', () => agentApi.localAction('models/unload'), 'Model unloaded. Model files were kept.', 'Could not unload the model.'),
		[run],
	);

	const remove = useCallback(async () => {
		if (!model) return;
		const ok = await dialog.confirm({
			title: `Delete ${name}?`,
			message: 'This removes only this model file from the device. You can download it again later.',
			confirmLabel: 'Delete model',
			danger: true,
		});
		if (!ok) return;
		await run(
			'delete',
			() => agentApi.localAction('models/delete', { model, confirm: model }),
			'Model deleted.',
			'Could not delete the model.',
		);
	}, [dialog, model, name, run]);

	const optimize = useCallback(async () => {
		setPending('optimize');
		try {
			const result = await agentApi.localAction<OptimizationResult>('memory/optimize');
			if (!alive.current) return;
			// The optimize response is a measurement report, not a status object: keep it separate from `local`.
			setOptimization(result);
			await refresh().catch(() => undefined);
			toast.success('Memory optimization finished.');
		} catch (error) {
			toast.error(errorText(error, 'Memory optimization failed.'));
		} finally {
			if (alive.current) setPending(null);
		}
	}, [refresh]);

	const openLogs = useCallback(async () => {
		setPending('logs');
		try {
			const result = await agentApi.localLogs();
			if (alive.current) setLogs(Array.isArray(result.lines) ? result.lines : []);
		} catch (error) {
			toast.error(errorText(error, 'Local inference logs are unavailable.'));
		} finally {
			if (alive.current) setPending(null);
		}
	}, []);

	const clearRecovery = useCallback(() => setRecovery(null), []),
		clearOptimization = useCallback(() => setOptimization(null), []),
		closeLogs = useCallback(() => setLogs(null), []);

	return useMemo(
		() => ({
			local,
			refresh,
			pending,
			loadText,
			logTail,
			recovery,
			clearRecovery,
			optimization,
			clearOptimization,
			logs,
			closeLogs,
			openLogs,
			download,
			activate,
			unload,
			remove,
			optimize,
		}),
		[
			local,
			refresh,
			pending,
			loadText,
			logTail,
			recovery,
			clearRecovery,
			optimization,
			clearOptimization,
			logs,
			closeLogs,
			openLogs,
			download,
			activate,
			unload,
			remove,
			optimize,
		],
	);
}

export type LocalModelApi = ReturnType<typeof useLocalModel>;
