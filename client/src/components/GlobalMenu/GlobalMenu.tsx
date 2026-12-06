import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronRight, House, Menu, Server, Settings2, Sparkles, TerminalSquare } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
export default function GlobalMenu() {
	const location = useLocation(),
		root = useRef<HTMLDivElement>(null),
		trigger = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false),
		[themes, setThemes] = useState(false);
	const { preference, isDark, setThemePreference } = useTheme();
	useEffect(() => {
		function outside(e: PointerEvent) {
			if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
		}
		function key(e: KeyboardEvent) {
			if (e.key === 'Escape') {
				setOpen(false);
				setThemes(false);
			}
		}
		document.addEventListener('pointerdown', outside);
		document.addEventListener('keydown', key);
		return () => {
			document.removeEventListener('pointerdown', outside);
			document.removeEventListener('keydown', key);
		};
	}, []);
	const home = location.pathname === '/admin' || location.pathname === '/admin/login';
	const host = location.pathname.startsWith('/host') || location.pathname.startsWith('/deployed/');
	const dev = location.pathname === '/dev';
	const agentic = location.pathname === '/agentic';
	return (
		<div className='global-menu-wrap' ref={root}>
			<button
				className='shared-menu-trigger'
				ref={trigger}
				type='button'
				aria-label='Open MyFile navigation'
				aria-haspopup='menu'
				aria-expanded={open}
				onClick={() => setOpen((v) => !v)}>
				<Menu size={20} />
			</button>
			{open && (
				<div className='global-menu-react' role='menu' aria-label='MyFile navigation menu'>
					<button className='global-menu-row' type='button' role='menuitem' aria-expanded={themes} onClick={() => setThemes((v) => !v)}>
						<Settings2 />
						<span>
							<strong>Select Theme</strong>
							<small>{preference === 'system' ? 'Default / System' : isDark ? 'Dark' : 'Light'}</small>
						</span>
						<ChevronRight />
					</button>
					{themes && (
						<div role='radiogroup' aria-label='Theme'>
							{(['light', 'dark', 'system'] as const).map((theme) => (
								<button
									role='radio'
									aria-checked={preference === theme}
									className='theme-choice'
									key={theme}
									onClick={() => {
										setThemePreference(theme);
										setOpen(false);
										setThemes(false);
									}}>
									{theme === 'system' ? 'Default / System' : theme === 'dark' ? 'Dark' : 'Light'}
								</button>
							))}
						</div>
					)}
					<div className='global-menu-group'>
						{!host && (
							<Link className='global-menu-row' role='menuitem' to='/host' onClick={() => setOpen(false)}>
								<Server />
								<span>
									<strong>Hosting</strong>
									<small>Deploy and manage applications</small>
								</span>
								<ChevronRight />
							</Link>
						)}
						{!dev && (
							<Link className='global-menu-row' role='menuitem' to='/dev' onClick={() => setOpen(false)}>
								<TerminalSquare />
								<span>
									<strong>Dev</strong>
									<small>Open Termux terminal</small>
								</span>
								<ChevronRight />
							</Link>
						)}
						{!agentic && (
							<Link className='global-menu-row' role='menuitem' to='/agentic' onClick={() => setOpen(false)}>
								<Sparkles />
								<span>
									<strong>Agentic Chat</strong>
									<small>Open the dedicated chat</small>
								</span>
								<ChevronRight />
							</Link>
						)}
						{!home && (
							<Link className='global-menu-row' role='menuitem' to='/admin' onClick={() => setOpen(false)}>
								<House />
								<span>
									<strong>Home</strong>
									<small>Return to MyFile</small>
								</span>
								<ChevronRight />
							</Link>
						)}
					</div>
				</div>
			)}
		</div>
	);
}
