import { useCallback, useEffect, useMemo, useState } from 'react';
import { agentApi, type AgentConfig, type LocalStatus } from '../../utils/api_request/agent';
import { STORAGE_KEYS } from '../../utils/storage';
import { buildModels, isLocalReady, modelReadiness } from '../Agent/helpers';
import useLocalModel from '../Agent/useLocalModel';
import useModelSelection from '../Agent/useModelSelection';

const PROVIDER_KEYS = [STORAGE_KEYS.agenticProvider];

/**
 * OpenRouter + local model choice for Agentic Chat. Both lists are kept in their own state and
 * combined purely, so whichever request resolves last cannot drop the other provider's models.
 */
export default function useAgenticModels() {
	const [config, setConfig] = useState<AgentConfig | null>(null),
		[local, setLocal] = useState<LocalStatus | null>(null),
		[loaded, setLoaded] = useState(false);
	const models = useMemo(() => buildModels(config, local), [config, local]);
	const selection = useModelSelection(PROVIDER_KEYS, models, local);
	const { provider, model } = selection;
	const localModel = useLocalModel(provider === 'local' ? model : '', models, local, setLocal);

	const load = useCallback(async () => {
		// Each list lands as soon as its own request answers; neither waits for nor overwrites the other.
		await Promise.allSettled([agentApi.status().then(setConfig), agentApi.localStatus().then(setLocal)]);
		setLoaded(true);
	}, []);
	useEffect(() => {
		void load();
	}, [load]);

	const current = models.find((entry) => entry.id === model && entry.provider === provider);
	const readiness = modelReadiness(current, local);
	const ready = provider === 'local' ? isLocalReady(local, model) : Boolean(config?.configured && model);

	return { config, local, loaded, models, ...selection, current, readiness, ready, localModel, reloadModels: load };
}
