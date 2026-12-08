import { createContext, useContext } from 'react';
import type { DevTerminalValue } from './useDevTerminal';

export const DevTerminalContext = createContext<DevTerminalValue | null>(null);

export const useDevTerminalContext = (): DevTerminalValue => {
	const value = useContext(DevTerminalContext);
	if (!value) throw new Error('Terminal components must be rendered inside DevTerminal.');
	return value;
};
