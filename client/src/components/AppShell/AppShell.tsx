import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { FolderOpen, PanelsTopLeft, Server, Sparkles, TerminalSquare } from 'lucide-react';
import { CapabilitiesContext } from '../../context/CapabilitiesContext';
import { readStorage, writeStorage } from '../../utils/storage';
import ConnectionStatus from '../ConnectionStatus/ConnectionStatus';
import GlobalMenu from '../GlobalMenu/GlobalMenu';
import ThemeToggle from '../ThemeToggle/ThemeToggle';
import BrandMark from '../BrandMark/BrandMark';
import SidePanelSplit, { useSidePanelDrag } from '../SidePanelSplit';
import ToolPanel, { TOOLS, TOOL_PANEL_SIZE_KEY, isToolPage, useMediaQuery, useToolPanel, type ToolId } from '../ToolPanel';
import ToolRail, { RAIL_PIN_KEY, type RailTool } from '../ToolRail';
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

/** At or below this width the tool panel is a full-screen sheet and the rail is a drawer. */
export const NARROW_QUERY = '(max-width: 760px)';
const PANEL_ID = 'tool-panel';

type AppShellProps = {
	/** Screen routes the tool side panel can render (App.tsx passes the same routes as the page). */
	panelRoutes?: ReactNode;
};

export default function AppShell({ panelRoutes = null }: AppShellProps): React.JSX.Element {
	const location = useLocation();
	const [authExpired, setAuthExpired] = useState(false);
	const [pinned, setPinned] = useState(() => readStorage(RAIL_PIN_KEY) === '1');
	const [drawerOpen, setDrawerOpen] = useState(false);
	const narrow = useMediaQuery(NARROW_QUERY);
	const panel = useToolPanel();
	const capabilities = useContext(CapabilitiesContext);
	const split = useSidePanelDrag({
		side: panel.side,
		defaultSize: 480,
		minSize: 320,
		maxSize: 1400,
		// Below ~600px the page's own desktop layout (e.g. Agentic's two columns) overflows: it follows the window, not its width.
		minPrimary: 600,
		collapseBelow: 160,
		storageKey: TOOL_PANEL_SIZE_KEY,
	});
	const drawerButton = useRef<HTMLButtonElement>(null);
	const isTerminal = location.pathname === '/dev';

	const tools = useMemo<RailTool[]>(() => {
		const enabled = (feature?: string) => !feature || !capabilities?.loaded || capabilities.capabilities[feature] === true;
		return TOOLS.filter((tool) => enabled(tool.feature)).map((tool) => ({
			...tool,
			current: isToolPage(tool, location.pathname, location.search),
		}));
	}, [capabilities, location.pathname, location.search]);
	// A tool that is the page itself is never opened twice; it comes back when the user leaves that page.
	const openTool = tools.find((tool) => tool.id === panel.tool && !tool.current) ?? null;
	// Narrow screens show the panel as a full-screen sheet: only when opened on this page, never restored from a
	// previous page load (the primary nav reloads the page, and a restored sheet would cover every page and the nav).
	const [sheetShown, setSheetShown] = useState(false);
	const shownTool = narrow && !sheetShown ? null : openTool;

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
	useEffect(() => {
		if (!narrow) setDrawerOpen(false);
	}, [narrow]);

	const togglePin = useCallback(() => {
		setPinned((value) => !value);
	}, []);
	useEffect(() => writeStorage(RAIL_PIN_KEY, pinned ? '1' : '0'), [pinned]);
	const { open: openPanel, close: closePanel } = panel;
	const { restore } = split;
	const openToolPanel = useCallback(
		(id: ToolId) => {
			openPanel(id);
			setSheetShown(true);
			restore();
		},
		[openPanel, restore],
	);
	const closeToolPanel = useCallback(() => {
		closePanel();
		setSheetShown(false);
	}, [closePanel]);
	const sheetOpen = narrow && shownTool !== null;
	useEffect(() => {
		if (!sheetOpen) return undefined;
		// Modals stop Escape in the capture phase, so this only closes the sheet when no dialog is open.
		const onKey = (event: KeyboardEvent) => {
			if (event.key === 'Escape') closeToolPanel();
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	}, [closeToolPanel, sheetOpen]);
	const toggleDrawer = useCallback(() => setDrawerOpen((value) => !value), []);
	const dismissDrawer = useCallback(() => {
		setDrawerOpen(false);
		drawerButton.current?.focus();
	}, []);
	const openAsPage = useCallback(() => {
		const target = panel.path || openTool?.href;
		closeToolPanel();
		if (target) window.location.assign(target);
	}, [closeToolPanel, openTool, panel.path]);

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
						<ConnectionStatus />
						{narrow && (
							<button
								ref={drawerButton}
								className='icon-button ghost'
								type='button'
								aria-label='Open a tool beside this page'
								title='Tools'
								aria-expanded={drawerOpen}
								onClick={toggleDrawer}>
								<PanelsTopLeft aria-hidden='true' />
							</button>
						)}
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
			<div className='app-body'>
				{!narrow && (
					<ToolRail
						tools={tools}
						openId={shownTool?.id ?? null}
						onOpen={openToolPanel}
						onClose={closeToolPanel}
						pinned={pinned}
						onTogglePin={togglePin}
						panelId={PANEL_ID}
					/>
				)}
				<SidePanelSplit
					split={split}
					className='app-split'
					paneId={PANEL_ID}
					label='Resize tool panel'
					overlay={narrow}
					pane={
						shownTool && (
							<ToolPanel
								tool={shownTool}
								side={panel.side}
								initialPath={panel.path || shownTool.href}
								routes={panelRoutes}
								onPathChange={panel.setPath}
								onSwap={panel.swap}
								onOpenPage={openAsPage}
								onClose={closeToolPanel}
								overlay={narrow}
							/>
						)
					}>
					{/* Keyed by path: each page mounts fresh. The panel lives outside it and survives in-app navigation. */}
					<main id='main' className='app-main' key={location.pathname}>
						<Outlet />
					</main>
				</SidePanelSplit>
				{narrow && drawerOpen && (
					<ToolRail
						variant='drawer'
						tools={tools}
						openId={shownTool?.id ?? null}
						onOpen={openToolPanel}
						onClose={closeToolPanel}
						onDismiss={dismissDrawer}
						panelId={PANEL_ID}
					/>
				)}
			</div>
		</div>
	);
}
