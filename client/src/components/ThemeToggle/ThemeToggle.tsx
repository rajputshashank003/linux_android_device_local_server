import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';

export default function ThemeToggle(): React.JSX.Element {
	const { isDark, toggleTheme } = useTheme();
	const label = isDark ? 'Switch to light theme' : 'Switch to dark theme';
	return (
		<button className='icon-button ghost theme-toggle' type='button' aria-label={label} title={label} onClick={toggleTheme}>
			{isDark ? <Sun aria-hidden='true' /> : <Moon aria-hidden='true' />}
		</button>
	);
}
