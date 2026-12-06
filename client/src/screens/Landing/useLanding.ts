import { useMemo } from 'react';
import { useTheme } from '../../context/ThemeContext';
export default function useLanding() {
	const theme = useTheme();
	return useMemo(
		() => ({
			githubUrl: 'https://github.com/rajputshashank003/linux_android_device_local_server',
			toggleTheme: theme.toggleTheme,
			isDark: theme.isDark,
		}),
		[theme.isDark, theme.toggleTheme],
	);
}
