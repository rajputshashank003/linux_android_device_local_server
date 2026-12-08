import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFeatures } from '../../context/CapabilitiesContext';
import { agentApi, type AgentConfig, type AgentFile, type LocalStatus } from '../../utils/api_request/agent';
import { STORAGE_KEYS } from '../../utils/storage';
import { buildModels, errorText, MAX_SELECTED_FILES, MAX_SELECTED_IMAGES, VISION_MODEL } from './helpers';
import useAgentAsk from './useAgentAsk';
import useAgentFiles from './useAgentFiles';
import useLocalModel from './useLocalModel';
import useModelSelection from './useModelSelection';

const PROVIDER_KEYS = [STORAGE_KEYS.agentProvider];
const FEATURE_KEYS = ['localAI', 'rag', 'memoryOptimization'] as const;

/** Agent section state. Data loads once on mount (and on Refresh); changing provider never refetches. */
export default function useAgent() {
	const [config, setConfig] = useState<AgentConfig | null>(null),
		[local, setLocal] = useState<LocalStatus | null>(null),
		[loading, setLoading] = useState(true),
		[loadError, setLoadError] = useState<string | null>(null),
		[selected, setSelected] = useState<string[]>([]),
		[selectionNotice, setSelectionNotice] = useState('');
	const generation = useRef(0);
	const features = useFeatures(FEATURE_KEYS);
	const files = useAgentFiles();
	const { setFiles, setRag } = files;

	const models = useMemo(() => buildModels(config, local), [config, local]);
	const selection = useModelSelection(PROVIDER_KEYS, models, local);
	const { provider, model, setModel } = selection;
	const localModel = useLocalModel(provider === 'local' ? model : '', models, local, setLocal);

	const load = useCallback(async () => {
		const ticket = ++generation.current;
		setLoading(true);
		setLoadError(null);
		const [configResult, filesResult, localResult, ragResult] = await Promise.allSettled([
			agentApi.status(),
			agentApi.files(),
			agentApi.localStatus(),
			agentApi.ragStatus(),
		]);
		if (ticket !== generation.current) return;
		if (configResult.status === 'fulfilled') setConfig(configResult.value);
		if (filesResult.status === 'fulfilled') setFiles(filesResult.value.items ?? []);
		if (localResult.status === 'fulfilled') setLocal(localResult.value);
		if (ragResult.status === 'fulfilled') setRag(ragResult.value);
		const failed = [configResult, filesResult].find((result) => result.status === 'rejected');
		setLoadError(failed && failed.status === 'rejected' ? errorText(failed.reason, 'Agent data is unavailable.') : null);
		setLoading(false);
	}, [setFiles, setRag]);

	useEffect(() => {
		const ref = generation;
		void load();
		return () => {
			ref.current++;
		};
	}, [load]);

	const chosenFiles = useMemo(
		() => selected.map((path) => files.files.find((entry) => entry.path === path)).filter((entry): entry is AgentFile => Boolean(entry)),
		[selected, files.files],
	);
	const imageCount = useMemo(() => chosenFiles.filter((entry) => entry.vision).length, [chosenFiles]);

	const toggleFile = useCallback(
		(file: AgentFile, checked: boolean) => {
			if (!checked) {
				setSelected((current) => current.filter((path) => path !== file.path));
				setSelectionNotice('');
				return;
			}
			if (selected.includes(file.path)) return;
			if (selected.length >= MAX_SELECTED_FILES) {
				setSelectionNotice('Select up to six files.');
				return;
			}
			if (file.vision && imageCount >= MAX_SELECTED_IMAGES) {
				setSelectionNotice('Select up to three images per question.');
				return;
			}
			if (file.vision && provider === 'local') {
				setSelectionNotice('Local AI is text-only; deselect images or choose OpenRouter vision explicitly.');
				return;
			}
			if (file.vision && model !== VISION_MODEL && models.some((entry) => entry.id === VISION_MODEL && entry.provider === 'openrouter')) {
				setModel(VISION_MODEL, 'openrouter');
				setSelectionNotice('Switched to the vision model for image questions.');
			} else setSelectionNotice('');
			setSelected((current) => [...current, file.path]);
		},
		[selected, imageCount, provider, models, model, setModel],
	);
	const clearSelection = useCallback(() => {
		setSelected([]);
		setSelectionNotice('');
	}, []);

	const asking = useAgentAsk({ provider, model, models, config, local, chosenFiles, localModel });

	return {
		features,
		config,
		local,
		loading,
		loadError,
		load,
		models,
		...selection,
		localModel,
		files,
		selected,
		chosenFiles,
		imageCount,
		toggleFile,
		clearSelection,
		selectionNotice,
		asking,
	};
}
