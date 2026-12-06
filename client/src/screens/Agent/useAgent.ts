import { createElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import { agentApi } from '../../utils/api_request/agent';
import { readStorage, writeStorage } from '../../utils/storage';
import type { AgentFile } from './context';
const SELECTION_KEY = 'myforever-agent-model-selection';
const PROVIDER_KEY = 'myforever-agent-provider';
const VISION_MODEL = 'nvidia/nemotron-3.5-super-vl:free';
export default function useAgent() {
	const [files, setFiles] = useState<AgentFile[]>([]),
		[models, setModels] = useState<Array<Record<string, unknown>>>([]),
		[provider, setProviderState] = useState<'openrouter' | 'local'>(() =>
			readStorage(PROVIDER_KEY, 'openrouter') === 'local' ? 'local' : 'openrouter',
		),
		[model, setModelState] = useState(() => readStorage(SELECTION_KEY, '')),
		[selected, setSelected] = useState<string[]>([]),
		[question, setQuestion] = useState(''),
		[filter, setFilter] = useState(''),
		[configured, setConfigured] = useState(false),
		[local, setLocal] = useState<Record<string, unknown>>({}),
		[optimization, setOptimization] = useState<Record<string, unknown> | null>(null),
		[rag, setRag] = useState<Record<string, unknown>>({}),
		[answer, setAnswer] = useState(''),
		[sources, setSources] = useState<Array<Record<string, unknown>>>([]),
		[status, setStatus] = useState('Loading agent…'),
		[loading, setLoading] = useState(true),
		[busy, setBusy] = useState(false);
	const history = useRef<Array<{ role: string; content: string }>>([]),
		localActionRef = useRef<(action: string, data?: Record<string, unknown>) => Promise<void>>(async () => {}),
		generation = useRef(0),
		ragTimer = useRef<number | null>(null);
	const setProvider = useCallback((value: 'openrouter' | 'local') => {
		setProviderState(value);
		writeStorage(PROVIDER_KEY, value);
	}, []);
	const setModel = useCallback(
		(value: string) => {
			setModelState(value);
			writeStorage(SELECTION_KEY, `${provider}:${value}`);
		},
		[provider],
	);
	const refresh = useCallback(async () => {
		const current = ++generation.current;
		setLoading(true);
		try {
			const [config, fileResult, localResult, ragResult] = await Promise.all([
				agentApi.status(),
				agentApi.files(),
				agentApi.localStatus(),
				agentApi.ragStatus(),
			]);
			if (current !== generation.current) return;
			const nextFiles = (fileResult.items || []) as AgentFile[],
				remote = (Array.isArray(config.models) ? config.models : []) as Array<Record<string, unknown>>;
			const locals: Array<Record<string, unknown>> = (Array.isArray(localResult.models) ? localResult.models : []).map((entry) => ({
				...(entry as Record<string, unknown>),
				provider: 'local',
			}));
			setFiles(nextFiles);
			setModels([...remote.map((entry) => ({ ...entry, provider: 'openrouter' })), ...locals]);
			setConfigured(Boolean(config.configured));
			setLocal(localResult);
			setRag(ragResult);
			const saved = readStorage(SELECTION_KEY, '');
			const savedProvider = saved.startsWith('local:') ? 'local' : saved.startsWith('openrouter:') ? 'openrouter' : provider;
			const savedModel = saved.includes(':') ? saved.slice(saved.indexOf(':') + 1) : saved;
			if (savedProvider !== provider) {
				setProviderState(savedProvider);
				writeStorage(PROVIDER_KEY, savedProvider);
			}
			const allowed = [...remote.map((entry) => String(entry.id)), ...locals.map((entry) => String(entry.id))];
			setModelState(
				allowed.includes(savedModel)
					? savedModel
					: String(savedProvider === 'local' ? localResult.activeModel || locals[0]?.id || '' : remote[0]?.id || ''),
			);
			setStatus(config.configured ? 'OpenRouter key ready' : 'OpenRouter key not configured');
		} catch (error) {
			if (current === generation.current) setStatus(error instanceof Error ? error.message : 'Agent data unavailable.');
		} finally {
			if (current === generation.current) setLoading(false);
		}
	}, [provider]);
	useEffect(() => {
		const generationRef = generation;
		void refresh();
		return () => {
			generationRef.current++;
			if (ragTimer.current !== null) window.clearTimeout(ragTimer.current);
		};
	}, [refresh]);
	useEffect(() => {
		const job = rag.job as Record<string, unknown> | undefined;
		if (!job?.running) return;
		ragTimer.current = window.setTimeout(
			() =>
				void agentApi
					.ragStatus()
					.then(setRag)
					.catch(() => setStatus('Index status unavailable.')),
			1000,
		);
		return () => {
			if (ragTimer.current !== null) window.clearTimeout(ragTimer.current);
		};
	}, [rag]);
	useEffect(() => {
		const download = local.download as Record<string, unknown> | undefined;
		if (!download?.running) return;
		const timer = window.setTimeout(() => {
			void agentApi
				.localStatus(model)
				.then(setLocal)
				.catch(() => setStatus('Local AI status unavailable while downloading.'));
		}, 1200);
		return () => window.clearTimeout(timer);
	}, [local, model]);
	const toggleFile = useCallback(
		(file: AgentFile, checked: boolean) => {
			const next = checked
				? selected.includes(file.path)
					? selected
					: [...selected, file.path]
				: selected.filter((path) => path !== file.path);
			const chosen = next.map((path) => files.find((entry) => entry.path === path)).filter((entry): entry is AgentFile => Boolean(entry));
			if (next.length > 6) {
				setStatus('Select up to six files.');
				return;
			}
			if (chosen.filter((entry) => entry.vision).length > 3) {
				setStatus('Select up to three images per question.');
				return;
			}
			if (provider === 'local' && chosen.some((entry) => entry.vision)) {
				setStatus('Local AI is text-only; deselect images or choose OpenRouter vision explicitly.');
				return;
			}
			if (chosen.some((entry) => entry.vision) && models.some((entry) => entry.id === VISION_MODEL)) setModel(VISION_MODEL);
			setSelected(next);
		},
		[files, models, provider, selected, setModel],
	);
	const ask = useCallback(async () => {
		const text = question.trim();
		if (!text) return;
		if (provider === 'openrouter' && !configured) {
			setStatus('OpenRouter API key is not configured on the server.');
			return;
		}
		const chosen = selected.map((path) => files.find((entry) => entry.path === path)).filter((entry): entry is AgentFile => Boolean(entry));
		if (selected.length > 6 || chosen.filter((entry) => entry.vision).length > 3) {
			setStatus(selected.length > 6 ? 'Select up to six files.' : 'Select up to three images per question.');
			return;
		}
		if (provider === 'local' && (!local.inferenceReady || local.activeModel !== model)) {
			const selectedModel = models.find((entry) => entry.id === model);
			const installed = Boolean(selectedModel?.installed);
			const action = installed ? 'models/activate' : 'models/download';
			const message = installed
				? `${String(selectedModel?.name || 'The selected model')} isn’t loaded yet. Load it to send your message.`
				: `${String(selectedModel?.name || 'The selected model')} isn’t installed yet. Download it to send your message.`;
			setStatus(message);
			toast.custom(
				(item) =>
					createElement(
						'div',
						{ className: 'agent-toast', role: 'status' },
						createElement('span', null, message),
						createElement(
							'button',
							{
								className: 'button',
								onClick: () => {
									toast.dismiss(item.id);
									void localActionRef.current(action);
								},
							},
							installed ? 'Load model' : 'Install model',
						),
					),
				{ duration: 5500 },
			);
			return;
		}
		setBusy(true);
		setStatus(
			chosen.some((entry) => entry.vision) ? 'Analyzing selected images…' : selected.length ? 'Reading selected files…' : 'Thinking…',
		);
		setAnswer('');
		try {
			const response =
				provider === 'local'
					? await agentApi.localChat({ question: text, selected, history: history.current.slice(-4) })
					: await agentApi.ask({ question: text, model, selected });
			const answerText = String(response.answer || '');
			setAnswer(answerText);
			setSources(Array.isArray(response.sources) ? (response.sources as Array<Record<string, unknown>>) : []);
			if (provider === 'local') {
				history.current = [...history.current, { role: 'user', content: text }, { role: 'assistant', content: answerText }].slice(-4);
			}
			setQuestion('');
			setStatus(
				(provider === 'local' ? 'Local answer ready' : 'Answer ready') +
					(Array.isArray(response.indexWarnings) && response.indexWarnings.length ? ` · ${response.indexWarnings.join(' ')}` : ''),
			);
		} catch (error) {
			setStatus(error instanceof Error ? error.message : 'Agent request failed.');
		} finally {
			setBusy(false);
		}
	}, [question, provider, configured, selected, files, local, model, models]);
	const localAction = useCallback(
		async (action: string, data: Record<string, unknown> = {}) => {
			try {
				setStatus(
					action.endsWith('activate')
						? 'Loading model…'
						: action.endsWith('download')
							? 'Starting model download…'
							: 'Updating local model…',
				);
				if (
					action === 'models/download' &&
					!confirm(`Download ${String(models.find((item) => item.id === model)?.name || 'the selected model')} from its verified source?`)
				)
					return;
				await agentApi.localAction(action, { model, ...data });
				setLocal(await agentApi.localStatus(model));
				setStatus('Local model status updated.');
			} catch (error) {
				setStatus(error instanceof Error ? error.message : 'Local model operation failed.');
			}
		},
		[model, models],
	);
	localActionRef.current = localAction;
	const showLocalLogs = useCallback(async () => {
		try {
			const result = await agentApi.localLogs();
			window.alert((Array.isArray(result.lines) ? result.lines : []).join('\n') || 'No local inference logs yet.');
		} catch (error) {
			setStatus(error instanceof Error ? error.message : 'Local inference logs unavailable.');
		}
	}, []);
	const saveTags = useCallback(
		async (file: AgentFile) => {
			const value = prompt(`Comma-separated tags for ${file.name}:`, (file.tags || []).join(', '));
			if (value === null) return;
			try {
				await agentApi.tags({
					path: file.path,
					tags: value
						.split(',')
						.map((tag) => tag.trim())
						.filter(Boolean),
				});
				setStatus(`Tags saved for ${file.name}`);
				await refresh();
			} catch (error) {
				setStatus(error instanceof Error ? error.message : 'Could not save tags.');
			}
		},
		[refresh],
	);
	const startIndex = useCallback(async (paths: string[]) => {
		if (!paths.length) {
			setStatus('Select at least one supported file.');
			return;
		}
		try {
			await agentApi.ragAction('index', { paths });
			setStatus('Index job started…');
			setRag(await agentApi.ragStatus());
		} catch (error) {
			setStatus(error instanceof Error ? error.message : 'Index job could not start.');
		}
	}, []);
	const removeIndex = useCallback(async (path: string) => {
		if (!confirm('Remove this file from the local index? The source file will not be deleted.')) return;
		try {
			await agentApi.ragAction('remove', { path });
			setRag(await agentApi.ragStatus());
			setStatus('Index removed.');
		} catch (error) {
			setStatus(error instanceof Error ? error.message : 'Could not remove index.');
		}
	}, []);
	const summarize = useCallback(async (path: string) => {
		try {
			setBusy(true);
			const result = await agentApi.localAction('documents/summarize', { path, task: prompt('Summary task', 'summary') || 'summary' });
			setAnswer(String(result.answer || ''));
			setSources(Array.isArray(result.sources) ? (result.sources as Array<Record<string, unknown>>) : []);
			setStatus('Document summary ready.');
		} catch (error) {
			setStatus(error instanceof Error ? error.message : 'Document summary failed.');
		} finally {
			setBusy(false);
		}
	}, []);
	const optimize = useCallback(async () => {
		try {
			setStatus('Checking memory before optimization…');
			const result = await agentApi.localAction('memory/optimize');
			setLocal(result);
			setOptimization(result);
			setStatus(String(result.message || 'Memory optimization completed.'));
		} catch (error) {
			setStatus(error instanceof Error ? error.message : 'Memory optimization failed.');
		}
	}, []);
	const filteredFiles = useMemo(
		() =>
			files
				.filter((file) => `${file.name} ${file.path} ${(file.tags || []).join(' ')}`.toLowerCase().includes(filter.trim().toLowerCase()))
				.slice(0, 250),
		[files, filter],
	);
	return useMemo(
		() => ({
			files,
			filteredFiles,
			models,
			provider,
			setProvider,
			model,
			setModel,
			selected,
			toggleFile,
			question,
			setQuestion,
			filter,
			setFilter,
			configured,
			local,
			optimization,
			rag,
			answer,
			sources,
			status,
			loading,
			busy,
			refresh,
			ask,
			localAction,
			showLocalLogs,
			saveTags,
			startIndex,
			removeIndex,
			summarize,
			optimize,
		}),
		[
			files,
			filteredFiles,
			models,
			provider,
			setProvider,
			model,
			setModel,
			selected,
			toggleFile,
			question,
			filter,
			configured,
			local,
			optimization,
			rag,
			answer,
			sources,
			status,
			loading,
			busy,
			refresh,
			ask,
			localAction,
			showLocalLogs,
			saveTags,
			startIndex,
			removeIndex,
			summarize,
			optimize,
		],
	);
}
