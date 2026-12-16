import { createContext, useContext } from 'react';
import type { LocalStatus } from '../../utils/api_request/agent';
import { AgentContext } from './context';
import type { AgentModel } from './helpers';
import type { LocalModelApi } from './useLocalModel';

/** What the local-model manager needs, so the Agent tool and Agentic Chat can show the same controls. */
export type LocalModelView = {
	local: LocalStatus | null;
	model: string;
	models: AgentModel[];
	localModel: LocalModelApi;
	features: { memoryOptimization?: boolean };
};

export const LocalModelViewContext = createContext<LocalModelView | null>(null);

/** The nearest LocalModelViewContext, else the Agent tool's own context. */
export function useLocalModelView(): LocalModelView {
	const view = useContext(LocalModelViewContext);
	const agent = useContext(AgentContext);
	if (view) return view;
	if (agent) return agent;
	throw new Error('The local model manager needs LocalModelViewContext or AgentContext.');
}
