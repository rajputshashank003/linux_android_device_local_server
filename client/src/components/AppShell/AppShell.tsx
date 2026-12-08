import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { FolderOpen, Server, Sparkles, TerminalSquare } from 'lucide-react';
import GlobalMenu from '../GlobalMenu/GlobalMenu';
import ThemeToggle from '../ThemeToggle/ThemeToggle';
import BrandMark from '../BrandMark/BrandMark';
import './AppShell.css';

export const PRIMARY_NAV = [
	{ href: '/admin', label: 'Files', icon: FolderOpen, match: (path: string) => path === '/admin' || path === '/admin/login' },
	{ href: '/agentic', label: 'Agentic', icon: Sparkles, match: (path: string) => path === '/agentic' },
	{ href: '/host', label: 'Hosting', icon: Server, match: (path: string) => path.startsWith('/host') || path.startsWith('/deployed/') },
	{ href: '/dev', label: 'Terminal', icon: TerminalSquare, match: (path: string) => path === '/dev' },
] as const;

const TITLES: Array<[(path: string) => boolean, string]> = [
	[(path) => path === '/agentic', 'Agentic Chat'],
	[(path) => path === '/host', 'Hosting'],
	[(path) => path === '/host/new', 'New deployment · Hosting'],
	[(path) => path === '/host/existing', 'Deployments · Hosting'],
	[(path) => path.startsWith('/deployed/'), 'Deployment · Hosting'],
	[(path) => path === '/dev', 'Terminal'],
];

export default function AppShell(): React.JSX.Element {
	const location = useLocation();
	const [authExpired, setAuthExpired] = useState(false);
	const isTerminal = location.pathname === '/dev';
	useEffect(() => {
		const handler = () => setAuthExpired(true);
		window.addEventListener('myforever:auth-required', handler);
		return () => window.removeEventListener('myforever:auth-required', handler);
	}, []);
	useEffect(() => {
		// The workspace (/admin) titles itself per section; parent effects run after the child's, so stay out of its way.
		const title = TITLES.find(([match]) => match(location.pathname))?.[1];
		if (title) document.title = `${title} · MyFile`;
	}, [location.pathname]);
	return (
		<div className={isTerminal ? 'app-shell is-terminal' : 'app-shell'}>
			<a className='skip-link' href='#main'>
				Skip to content
			</a>
			<header className='app-header'>
				<div className='app-header-inner'>
					<a className='app-brand' href='/admin' aria-label='MyFile home'>
						<BrandMark />
						<span>MyFile</span>
					</a>
					{/* Plain links: the server decides per page whether React or the legacy page is served. */}
					<nav className='app-nav' aria-label='Primary'>
						{PRIMARY_NAV.map(({ href, label, icon: Icon, match }) => (
							<a key={href} href={href} aria-current={match(location.pathname) ? 'page' : undefined}>
								<Icon aria-hidden='true' />
								<span>{label}</span>
							</a>
						))}
					</nav>
					<div className='app-header-actions'>
						<ThemeToggle />
						<GlobalMenu />
					</div>
				</div>
			</header>
			{authExpired && (
				<div className='auth-banner' role='alert'>
					<span>Your session expired. Reload to sign in again.</span>
					<button className='button sm' type='button' onClick={() => window.location.reload()}>
						Reload
					</button>
				</div>
			)}
			<main id='main' className='app-main' key={location.pathname}>
				<Outlet />
			</main>
		</div>
	);
}
