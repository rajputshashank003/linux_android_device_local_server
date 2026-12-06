import { useReducedMotion, motion } from 'framer-motion';
import { useDashboardContext } from '../context';
export default function PreviewNotice(): React.JSX.Element {
	const { theme, isDark, toggleTheme } = useDashboardContext();
	const reduceMotion = useReducedMotion();
	return (
		<motion.main
			className='container preview-main'
			initial={reduceMotion ? false : { opacity: 0, y: 6 }}
			animate={{ opacity: 1, y: 0 }}
			transition={{ duration: reduceMotion ? 0 : 0.2 }}>
			<div className='preview-banner'>
				<h1 className='preview-title'>Admin portal migration preview</h1>
				<p>
					This is a local UI shell for device review. Existing admin features remain on the original page until each migration phase passes
					its behavior and security checks.
				</p>
				<p>
					<strong>Current page:</strong> admin route UI preview (no backend connection). <strong>Theme:</strong> {theme} (
					{isDark ? 'dark' : 'light'}).
				</p>
				<button className='button' type='button' onClick={toggleTheme}>
					Switch theme
				</button>{' '}
				<a className='button' href='/'>
					Public landing
				</a>
			</div>
		</motion.main>
	);
}
