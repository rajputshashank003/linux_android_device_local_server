import { createContext, useContext } from 'react';
import type { DevTerminalValue } from './useDevTerminal';
import type { TerminalPageValue } from './useTerminalPage';

/** One terminal pane (its xterm, socket, session selection, clipboard and fullscreen). */
export const DevTerminalContext = createContext<DevTerminalValue | null>(null);

/** The whole /dev page: split layout, active pane, shared settings and sessions, extra keys. */
export const TerminalPageContext = createContext<TerminalPageValue | null>(null);

export const useDevTerminalContext = (): DevTerminalValue => {
	const value = useContext(DevTerminalContext);
	if (!value) throw new Error('Terminal pane components must be rendered inside a TerminalPane.');
	return value;
};

export const useTerminalPageContext = (): TerminalPageValue => {
	const value = useContext(TerminalPageContext);
	if (!value) throw new Error('Terminal components must be rendered inside DevTerminal.');
	return value;
};
