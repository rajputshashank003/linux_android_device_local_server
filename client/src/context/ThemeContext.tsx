import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
type ThemePreference = 'light' | 'dark' | 'system';
type ThemeContextValue = {
	preference: ThemePreference;
	isDark: boolean;
	toggleTheme: () => void;
	setThemePreference: (preference: ThemePreference) => void;
};
/** Exported only so the tool side panel can bridge the value into its separate React root. */
export const ThemeContext = createContext<ThemeContextValue | null>(null);
export const THEME_STORAGE_KEY = 'myforever-theme';
function readPreference(): ThemePreference {
	try {
		const value = window.localStorage.getItem(THEME_STORAGE_KEY);
		return value === 'light' || value === 'dark' || value === 'system' ? value : 'system';
	} catch {
		return 'system';
	}
}
export function ThemeProvider({ children }: { children: ReactNode }): React.JSX.Element {
	const [preference, setPreference] = useState<ThemePreference>(readPreference);
	const [systemDark, setSystemDark] = useState(() => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false);
	const isDark = preference === 'dark' || (preference === 'system' && systemDark);
	useEffect(() => {
		const query = window.matchMedia?.('(prefers-color-scheme: dark)');
		if (!query) return;
		const update = (event: MediaQueryListEvent) => setSystemDark(event.matches);
		// Safari < 14 and old Android WebViews only implement the deprecated addListener API.
		if (typeof query.addEventListener === 'function') {
			query.addEventListener('change', update);
			return () => query.removeEventListener('change', update);
		}
		query.addListener?.(update);
		return () => query.removeListener?.(update);
	}, []);
	// Another tab changed the saved theme: follow it so open tabs never disagree.
	useEffect(() => {
		const sync = (event: StorageEvent) => {
			if (event.key === THEME_STORAGE_KEY || event.key === null) setPreference(readPreference());
		};
		window.addEventListener('storage', sync);
		return () => window.removeEventListener('storage', sync);
	}, []);
	// Legacy parity: applying the theme never writes storage; only an explicit toggle does.
	useEffect(() => {
		document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
		document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isDark ? '#09090b' : '#fafafa');
	}, [isDark]);
	// Legacy parity (landing.html): toggle flips the *resolved* theme, so "system + dark OS" goes to light in one click.
	const toggleTheme = useCallback(() => {
		const next: ThemePreference = isDark ? 'light' : 'dark';
		try {
			window.localStorage.setItem(THEME_STORAGE_KEY, next);
		} catch {
			/* optional storage */
		}
		setPreference(next);
	}, [isDark]);
	const setThemePreference = useCallback((next: ThemePreference) => {
		try {
			window.localStorage.setItem(THEME_STORAGE_KEY, next);
		} catch {
			/* optional storage */
		}
		setPreference(next);
	}, []);
	const value = useMemo(
		() => ({ preference, isDark, toggleTheme, setThemePreference }),
		[preference, isDark, toggleTheme, setThemePreference],
	);
	return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
export function useTheme(): ThemeContextValue {
	const value = useContext(ThemeContext);
	if (!value) throw new Error('useTheme must be used inside ThemeProvider.');
	return value;
}
