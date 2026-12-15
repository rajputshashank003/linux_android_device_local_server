import { createContext, useContext } from 'react';

/**
 * False for a screen that is kept mounted but hidden (recently used Workspace sections), so it can be shown again
 * instantly. Hidden screens pause polling (usePolling) and leave keyboard shortcuts to the visible one.
 */
export const ActiveContext = createContext(true);

export const useActive = (): boolean => useContext(ActiveContext);
