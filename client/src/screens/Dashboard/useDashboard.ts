import { useMemo } from 'react';
import { useTheme } from '../../context/ThemeContext';
export default function useDashboard() {
	const { preference, isDark, toggleTheme } = useTheme();
	return useMemo(() => ({ theme: preference, isDark, toggleTheme }), [preference, isDark, toggleTheme]);
}
