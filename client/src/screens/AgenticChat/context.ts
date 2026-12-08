import { createContext, useContext } from 'react';
import type useAgenticChat from './useAgenticChat';

export type AgenticValue = ReturnType<typeof useAgenticChat>;

export const AgenticContext = createContext<AgenticValue | null>(null);
export const useAgenticContext = (): AgenticValue => {
	const value = useContext(AgenticContext);
	if (!value) throw new Error('Agentic Chat requires AgenticContext.');
	return value;
};
