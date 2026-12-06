import { createContext, useContext } from 'react';
export type DashboardContextValue = { theme: string; isDark: boolean; toggleTheme: () => void };
export const DashboardContext = createContext<DashboardContextValue | null>(null);
export function useDashboardContext(): DashboardContextValue {
	const value = useContext(DashboardContext);
	if (!value) throw new Error('Dashboard components must be rendered inside DashboardContext.');
	return value;
}
