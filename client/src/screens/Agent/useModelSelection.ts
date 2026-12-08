import { useCallback, useMemo, useState } from 'react';
import type { AgentProvider, LocalStatus } from '../../utils/api_request/agent';
import { readChoice, readStorage, STORAGE_KEYS, writeStorage } from '../../utils/storage';
import { parseSelection, pickModel, type AgentModel } from './helpers';

const PROVIDERS = ['openrouter', 'local'] as const;

/**
 * Provider + model choice persisted in localStorage. The provider is only ever changed by the user,
 * never by a data refresh, and the effective model is always one that belongs to the active provider.
 */
export default function useModelSelection(providerKeys: string[], models: AgentModel[], local: LocalStatus | null) {
	const [provider, setProviderState] = useState<AgentProvider>(() => {
		const saved = parseSelection(readStorage(STORAGE_KEYS.agentModelSelection));
		return readChoice(providerKeys, PROVIDERS, saved.provider ?? 'openrouter');
	});
	const [chosen, setChosen] = useState<Record<AgentProvider, string>>(() => {
		const saved = parseSelection(readStorage(STORAGE_KEYS.agentModelSelection));
		return {
			openrouter: saved.provider !== 'local' ? saved.model : '',
			local: saved.provider !== 'openrouter' ? saved.model : '',
		};
	});
	const model = useMemo(() => pickModel(provider, models, local, chosen[provider]), [provider, models, local, chosen]);

	const setProvider = useCallback(
		(next: AgentProvider) => {
			setProviderState(next);
			for (const key of providerKeys) writeStorage(key, next);
			const nextModel = pickModel(next, models, local, chosen[next]);
			if (nextModel) writeStorage(STORAGE_KEYS.agentModelSelection, `${next}:${nextModel}`);
		},
		[providerKeys, models, local, chosen],
	);

	const setModel = useCallback(
		(id: string, nextProvider: AgentProvider = provider) => {
			if (nextProvider !== provider) {
				setProviderState(nextProvider);
				for (const key of providerKeys) writeStorage(key, nextProvider);
			}
			setChosen((current) => ({ ...current, [nextProvider]: id }));
			writeStorage(STORAGE_KEYS.agentModelSelection, `${nextProvider}:${id}`);
		},
		[provider, providerKeys],
	);

	return { provider, setProvider, model, setModel };
}
