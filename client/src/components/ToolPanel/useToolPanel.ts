import { useCallback, useEffect, useState } from 'react';
import { readStorage, writeStorage } from '../../utils/storage';
import { findTool, isSafePanelPath, type ToolId } from './tools';

export const TOOL_PANEL_KEY = 'myforever-tool-panel';
export const TOOL_PANEL_SIZE_KEY = 'myforever-tool-panel-size';

export type PanelSide = 'start' | 'end';
export type ToolPanelState = { tool: ToolId | null; side: PanelSide; path: string };

const CLOSED: ToolPanelState = { tool: null, side: 'end', path: '' };

/** Restores the panel saved before the last full page load; anything unknown or unsafe is dropped. */
export const readToolPanel = (): ToolPanelState => {
	try {
		const saved = JSON.parse(readStorage(TOOL_PANEL_KEY)) as Partial<ToolPanelState> | null;
		const side: PanelSide = saved?.side === 'start' ? 'start' : 'end';
		const tool = findTool(saved?.tool);
		if (!tool) return { ...CLOSED, side };
		return { tool: tool.id, side, path: isSafePanelPath(saved?.path) ? saved.path : tool.href };
	} catch {
		return CLOSED;
	}
};

export type ToolPanelApi = ToolPanelState & {
	open: (id: ToolId) => void;
	close: () => void;
	swap: () => void;
	setPath: (path: string) => void;
};

/** Open tool, side and in-panel location, persisted so the panel survives the full page loads of the primary nav. */
const useToolPanel = (): ToolPanelApi => {
	const [state, setState] = useState<ToolPanelState>(readToolPanel);
	useEffect(() => writeStorage(TOOL_PANEL_KEY, JSON.stringify(state)), [state]);
	const open = useCallback((id: ToolId) => {
		const tool = findTool(id);
		if (!tool) return;
		setState((prev) => (prev.tool === id ? prev : { ...prev, tool: id, path: tool.href }));
	}, []);
	const close = useCallback(() => setState((prev) => ({ ...prev, tool: null, path: '' })), []);
	const swap = useCallback(() => setState((prev) => ({ ...prev, side: prev.side === 'end' ? 'start' : 'end' })), []);
	const setPath = useCallback((path: string) => {
		if (!isSafePanelPath(path)) return;
		setState((prev) => (prev.tool && prev.path !== path ? { ...prev, path } : prev));
	}, []);
	return { ...state, open, close, swap, setPath };
};

export default useToolPanel;
