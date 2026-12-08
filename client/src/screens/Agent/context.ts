import { createContext, useContext } from 'react';
import type { AgentSource } from '../../utils/api_request/agent';
import type useAgent from './useAgent';

export type AgentLogEntry = {
	id: number;
	kind: 'user' | 'answer' | 'error';
	text: string;
	at: number;
	sources?: AgentSource[];
	meta?: string;
};

export type AgentValue = ReturnType<typeof useAgent>;

export const AgentContext = createContext<AgentValue | null>(null);
export function useAgentContext(): AgentValue {
	const value = useContext(AgentContext);
	if (!value) throw new Error('Agent requires AgentContext.');
	return value;
}
