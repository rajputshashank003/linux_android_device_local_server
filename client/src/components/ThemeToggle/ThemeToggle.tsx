import { flushSync } from 'react-dom';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { is_lite } from '../../utils/lite_mode';
import './ThemeToggle.css';

type ViewTransitionDocument = Document & { startViewTransition?: (update: () => void) => { ready: Promise<void> } };

const reduced_motion = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/**
 * Light/dark switch: a glass track whose knob slides between moon and sun. Where the browser supports View
 * Transitions the new theme spreads from the button in a circle; otherwise, in lite mode and with reduced motion, it
 * switches at once. Every React root (the page and the tool panel) reads the theme from <html>, so they change together.
 */
export default function ThemeToggle(): React.JSX.Element {
	const { isDark, toggleTheme } = useTheme();
	const label = isDark ? 'Switch to light theme' : 'Switch to dark theme';
	const toggle = (event: React.MouseEvent<HTMLButtonElement>) => {
		const doc = document as ViewTransitionDocument;
		if (!doc.startViewTransition || is_lite() || reduced_motion()) {
			toggleTheme();
			return;
		}
		const box = event.currentTarget.getBoundingClientRect();
		const x = box.left + box.width / 2;
		const y = box.top + box.height / 2;
		const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
		const root = document.documentElement;
		root.style.setProperty('--reveal-x', `${x}px`);
		root.style.setProperty('--reveal-y', `${y}px`);
		root.style.setProperty('--reveal-r', `${Math.ceil(radius)}px`);
		const next = isDark ? 'light' : 'dark';
		doc.startViewTransition(() => {
			flushSync(toggleTheme);
			root.dataset.theme = next; // the provider's effect may run after the snapshot; set it now
		});
	};
	return (
		<button
			className='theme-toggle'
			type='button'
			aria-label={label}
			data-tooltip={label}
			data-dark={isDark ? 'true' : 'false'}
			onClick={toggle}>
			<span className='theme-toggle-track' aria-hidden='true'>
				<Moon className='theme-toggle-moon' />
				<Sun className='theme-toggle-sun' />
				<span className='theme-toggle-knob' />
			</span>
		</button>
	);
}
