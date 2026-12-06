import { createContext, useContext } from 'react';
export type AgenticValue = { owner: string };
export const AgenticContext = createContext<AgenticValue | null>(null);
export function useAgenticContext(): AgenticValue {
	const value = useContext(AgenticContext);
	if (!value) throw new Error('Agentic Chat requires AgenticContext.');
	return value;
}
