import { createContext, useContext } from 'react';

/**
 * The shell's page change (closes a side-panel copy of the target tool first, then navigates in place).
 * Null outside AppShell, e.g. inside the tool panel's own router, where links fall back to a normal page load.
 */
export const ShellNavigationContext = createContext<((href: string) => void) | null>(null);

export const useShellNavigation = (): ((href: string) => void) | null => useContext(ShellNavigationContext);
