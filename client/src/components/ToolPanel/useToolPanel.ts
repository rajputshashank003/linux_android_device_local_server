import { useCallback, useEffect, useState } from 'react';
import { readStorage, writeStorage } from '../../utils/storage';
import { LEGACY_TOOLS, findTool, isSafePanelPath, type ToolId } from './tools';

export const TOOL_PANEL_KEY = 'myforever-tool-panel';
export const TOOL_PANEL_SIZE_KEY = 'myforever-tool-panel-size';
/** The workspace section last opened in the Tools panel, so it reopens there. */
export const TOOLS_LAST_KEY = 'myforever-tools-last';

export type PanelSide = 'start' | 'end';
export type ToolPanelState = { tool: ToolId | null; side: PanelSide; path: string };

const CLOSED: ToolPanelState = { tool: null, side: 'end', path: '' };

/** Restores the panel saved before the last full page load; anything unknown or unsafe is dropped. */
export const readToolPanel = (): ToolPanelState => {
	try {
		const saved = JSON.parse(readStorage(TOOL_PANEL_KEY)) as Partial<ToolPanelState> | null;
		const side: PanelSide = saved?.side === 'start' ? 'start' : 'end';
		const saved_id = typeof saved?.tool === 'string' ? saved.tool : null;
		// Files, Clipboard, Health and Database were separate panel tools; they are sections of Tools now.
		if (saved_id && saved_id in LEGACY_TOOLS) {
			return { tool: 'tools', side, path: isSafePanelPath(saved?.path) ? saved.path : LEGACY_TOOLS[saved_id] };
		}
		const tool = findTool(saved_id);
		if (!tool) return { ...CLOSED, side };
		return { tool: tool.id, side, path: isSafePanelPath(saved?.path) ? saved.path : tool.href };
	} catch {
		return CLOSED;
	}
};

export type ToolPanelApi = ToolPanelState & {
	/** Opens a tool; `path` is where it starts (the tool's page when omitted). */
	open: (id: ToolId, path?: string) => void;
	close: () => void;
	swap: () => void;
	setPath: (path: string) => void;
};

/** Open tool, side and in-panel location, persisted so the panel survives full page loads. */
const useToolPanel = (): ToolPanelApi => {
	const [state, setState] = useState<ToolPanelState>(readToolPanel);
	useEffect(() => writeStorage(TOOL_PANEL_KEY, JSON.stringify(state)), [state]);
	useEffect(() => {
		if (state.tool === 'tools' && state.path) writeStorage(TOOLS_LAST_KEY, state.path);
	}, [state.path, state.tool]);
	const open = useCallback((id: ToolId, path?: string) => {
		const tool = findTool(id);
		if (!tool) return;
		const start = path && isSafePanelPath(path) ? path : tool.href;
		setState((prev) => (prev.tool === id ? prev : { ...prev, tool: id, path: start }));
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
