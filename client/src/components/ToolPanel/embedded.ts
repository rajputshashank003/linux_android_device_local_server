import { createContext, useContext } from 'react';

/** Marks the element that hosts a screen embedded in the tool side panel. */
export const TOOL_PANEL_ATTR = 'data-tool-panel';

/** True inside the tool side panel. Screens read it to skip page-global side effects (document.title, global shortcuts). */
export const EmbeddedContext = createContext(false);

export const useIsEmbedded = (): boolean => useContext(EmbeddedContext);

/**
 * Whether a document-level keyboard shortcut belongs to this screen instance. The main page owns
 * shortcuts unless focus is inside the side panel; an embedded screen owns them only while focus is in the panel.
 */
export const ownsShortcut = (embedded: boolean, target: EventTarget | null): boolean => {
	const element = target instanceof Element ? target : null;
	const inPanel = Boolean(element?.closest(`[${TOOL_PANEL_ATTR}]`));
	return embedded ? inPanel : !inPanel;
};
