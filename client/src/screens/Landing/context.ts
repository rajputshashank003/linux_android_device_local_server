import { createContext, useContext } from 'react';
export type LandingContextValue = { githubUrl: string; toggleTheme: () => void; isDark: boolean };
export const LandingContext = createContext<LandingContextValue | null>(null);
export function useLandingContext(): LandingContextValue {
	const value = useContext(LandingContext);
	if (!value) throw new Error('Landing components must be rendered inside LandingContext.');
	return value;
}
