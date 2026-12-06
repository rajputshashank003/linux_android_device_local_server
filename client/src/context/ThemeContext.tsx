import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
type ThemePreference = 'light' | 'dark' | 'system';
type ThemeContextValue = { preference: ThemePreference; isDark: boolean; toggleTheme: () => void };
const ThemeContext = createContext<ThemeContextValue | null>(null);
const STORAGE_KEY = 'myforever-theme';
function readPreference(): ThemePreference { try { const value = window.localStorage.getItem(STORAGE_KEY); return value === 'light' || value === 'dark' || value === 'system' ? value : 'system'; } catch { return 'system'; } }
export function ThemeProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [preference, setPreference] = useState<ThemePreference>(readPreference);
  const [systemDark, setSystemDark] = useState(() => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false);
  const isDark = preference === 'dark' || (preference === 'system' && systemDark);
  useEffect(() => { const query = window.matchMedia?.('(prefers-color-scheme: dark)'); if (!query) return; const update = (event: MediaQueryListEvent) => setSystemDark(event.matches); query.addEventListener('change', update); return () => query.removeEventListener('change', update); }, []);
  useEffect(() => { document.documentElement.dataset.theme = isDark ? 'dark' : 'light'; document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isDark ? '#101713' : '#f5f8f4'); try { window.localStorage.setItem(STORAGE_KEY, preference); } catch { /* optional storage */ } }, [isDark, preference]);
  const toggleTheme = useCallback(() => setPreference((current) => current === 'dark' ? 'light' : 'dark'), []);
  const value = useMemo(() => ({ preference, isDark, toggleTheme }), [preference, isDark, toggleTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
export function useTheme(): ThemeContextValue { const value = useContext(ThemeContext); if (!value) throw new Error('useTheme must be used inside ThemeProvider.'); return value; }
