import { Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { House, LayoutGrid, PanelsTopLeft, Server, Sparkles, TerminalSquare } from 'lucide-react';
import { CapabilitiesContext } from '../../context/CapabilitiesContext';
import { readStorage, writeStorage } from '../../utils/storage';
import ConnectionStatus from '../ConnectionStatus/ConnectionStatus';
import GlobalMenu from '../GlobalMenu/GlobalMenu';
import ThemeToggle from '../ThemeToggle/ThemeToggle';
import BrandMark from '../BrandMark/BrandMark';
import Sheet, { type SheetSnap } from '../Sheet/Sheet';
import SidePanelSplit, { useSidePanelDrag } from '../SidePanelSplit';
import ToolPanel, { TOOLS, TOOL_PANEL_SIZE_KEY, isToolPage, useMediaQuery, useToolPanel, type ToolId } from '../ToolPanel';
import { TOOLS_LAST_KEY } from '../ToolPanel/useToolPanel';
import { findTool, panelSection, toolsPanelPath } from '../ToolPanel/tools';
import ToolRail, { RAIL_PIN_KEY, type RailTool } from '../ToolRail';
import AppLink from './AppLink';
import { routes_in_app } from './navigation';
import MobileTabBar from './MobileTabBar';
import { useTyping } from './useTyping';
import useScrolled from './useScrolled';
import { usePillTabs } from '../PillTabs/usePillTabs';
import { ShellNavigationContext } from './ShellNavigation';
import PageErrorBoundary from '../PageErrorBoundary/PageErrorBoundary';
import { prefetch_when_idle } from '../../routes/lazy_pages';
import './AppShell.css';

export const PRIMARY_NAV = [
	{ href: '/home', label: 'Home', icon: House, match: (path: string) => path === '/home' },
	{ href: '/admin', label: 'Tools', icon: LayoutGrid, match: (path: string) => path === '/admin' || path === '/admin/login' },
	{ href: '/agentic', label: 'Agentic', icon: Sparkles, match: (path: string) => path === '/agentic' },
	{ href: '/host', label: 'Hosting', icon: Server, match: (path: string) => path.startsWith('/host') || path.startsWith('/deployed/') },
	{ href: '/dev', label: 'Terminal', icon: TerminalSquare, match: (path: string) => path === '/dev' },
] as const;

const TITLES: Array<[(path: string) => boolean, string]> = [
	[(path) => path === '/home', 'Home'],
	[(path) => path === '/agentic', 'Agentic Chat'],
	[(path) => path === '/host', 'Hosting'],
	[(path) => path === '/host/new', 'New deployment · Hosting'],
	[(path) => path === '/host/existing', 'Deployments · Hosting'],
	[(path) => path.startsWith('/deployed/'), 'Deployment · Hosting'],
	[(path) => path === '/dev', 'Terminal'],
];

/** At or below this width the tool panel is a bottom sheet, the rail is a drawer and the nav is a bottom tab bar. */
export const NARROW_QUERY = '(max-width: 760px)';
const PANEL_ID = 'tool-panel';

type AppShellProps = {
	/** Screen routes the tool side panel can render (App.tsx passes the same routes as the page). */
	panelRoutes?: ReactNode;
};

/** Shown for the moment a page's code is still downloading. */
export function PageLoading(): React.JSX.Element {
	return (
		<div className='page-loading' role='status' aria-label='Loading page'>
			<span className='skeleton page-loading-title' />
			<span className='skeleton page-loading-line' />
			<span className='skeleton page-loading-block' />
		</div>
	);
}

export default function AppShell({ panelRoutes = null }: AppShellProps): React.JSX.Element {
	const location = useLocation();
	const navigate = useNavigate();
	const [authExpired, setAuthExpired] = useState(false);
	const [pinned, setPinned] = useState(() => readStorage(RAIL_PIN_KEY) === '1');
	const [drawerOpen, setDrawerOpen] = useState(false);
	// Phones: the sheet opens only from this page load (a sheet restored after a reload would cover the page), and
	// stays open across in-app navigation.
	const [sheetShown, setSheetShown] = useState(false);
	const [sheetSnap, setSheetSnap] = useState<SheetSnap>('half');
	const [pendingHref, setPendingHref] = useState<string | null>(null);
	const narrow = useMediaQuery(NARROW_QUERY);
	const typing = useTyping(narrow);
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
	// Pages that fill the screen height themselves (they subtract the tab bar instead of padding below it).
	const fillsScreen = isTerminal || location.pathname === '/agentic';

	const tools = useMemo<RailTool[]>(() => {
		const enabled = (feature?: string) => !feature || !capabilities?.loaded || capabilities.capabilities[feature] === true;
		return TOOLS.filter((tool) => enabled(tool.feature)).map((tool) => ({
			...tool,
			current: isToolPage(tool, location.pathname),
		}));
	}, [capabilities, location.pathname]);
	// A tool that is the page itself is never opened twice; it comes back when the user leaves that page.
	const openTool = tools.find((tool) => tool.id === panel.tool && !tool.current) ?? null;
	const shownTool = narrow && !sheetShown ? null : openTool;

	useEffect(() => {
		const handler = () => setAuthExpired(true);
		window.addEventListener('myforever:auth-required', handler);
		return () => window.removeEventListener('myforever:auth-required', handler);
	}, []);
	useEffect(() => {
		// The workspace (/admin) titles itself per section; parent effects run after the child's, so stay out of its way.
		const title = TITLES.find(([match]) => match(location.pathname))?.[1];
		if (title) document.title = `${title} · YouNode`;
	}, [location.pathname]);
	useEffect(() => {
		if (!narrow) setDrawerOpen(false);
	}, [narrow]);
	useEffect(() => writeStorage(RAIL_PIN_KEY, pinned ? '1' : '0'), [pinned]);
	useEffect(() => prefetch_when_idle(), []);

	const { open: openPanel, close: closePanel } = panel;
	const { restore } = split;
	const togglePin = useCallback(() => setPinned((value) => !value), []);
	const openToolPanel = useCallback(
		(id: ToolId) => {
			openPanel(id, id === 'tools' ? toolsPanelPath(location.pathname, location.search, readStorage(TOOLS_LAST_KEY) || null) : undefined);
			setSheetShown(true);
			setSheetSnap('half');
			restore();
		},
		[location.pathname, location.search, openPanel, restore],
	);
	const closeToolPanel = useCallback(() => {
		closePanel();
		setSheetShown(false);
	}, [closePanel]);
	/**
	 * In-app navigation. When the target page is the tool open in the panel (Terminal beside the page, then opening
	 * the Terminal page), the panel copy is closed first and the page opens after it has unmounted, so one session is
	 * never attached twice.
	 */
	const go = useCallback(
		(href: string) => {
			const url = new URL(href, window.location.origin);
			const tool = findTool(panel.tool);
			if (tool && isToolPage(tool, url.pathname)) {
				closeToolPanel();
				setPendingHref(href);
				return;
			}
			navigate(href);
		},
		[closeToolPanel, navigate, panel.tool],
	);
	useEffect(() => {
		if (!pendingHref) return undefined;
		// Runs after the panel's root scheduled its unmount (ToolHost cleanup), so this navigation comes after it.
		const timer = window.setTimeout(() => {
			setPendingHref(null);
			navigate(pendingHref);
		}, 0);
		return () => window.clearTimeout(timer);
	}, [navigate, pendingHref]);
	const toggleDrawer = useCallback(() => setDrawerOpen((value) => !value), []);
	const dismissDrawer = useCallback(() => {
		setDrawerOpen(false);
		drawerButton.current?.focus();
	}, []);
	const openAsPage = useCallback(() => {
		const target = panel.path || openTool?.href;
		closeToolPanel();
		if (!target) return;
		// After the panel's root has unmounted (see go), in the app when React serves the page, else a normal load.
		if (routes_in_app(target, capabilities?.capabilities, capabilities?.loaded ?? false)) setPendingHref(target);
		else window.location.assign(target);
	}, [capabilities, closeToolPanel, openTool, panel.path]);

	const navItems = PRIMARY_NAV.map(({ href, label, icon, match }) => ({ href, label, icon, current: match(location.pathname) }));
	const navRef = usePillTabs(navItems.find((item) => item.current)?.href);
	const scrolled = useScrolled();
	const toolPanel = shownTool && (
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
			section={panelSection(shownTool.id, panel.path)}
		/>
	);

	return (
		<div
			className={['app-shell', isTerminal && 'is-terminal', fillsScreen && 'is-fill'].filter(Boolean).join(' ')}
			data-narrow={narrow || undefined}
			data-tabbar-hidden={narrow && (typing || Boolean(toolPanel)) ? true : undefined}>
			<a className='skip-link' href='#main'>
				Skip to content
			</a>
			<header className='app-header' data-scrolled={scrolled || undefined}>
				<div className='app-header-inner'>
					<AppLink className='app-brand' href='/home' label='YouNode home' onNavigate={go}>
						<BrandMark />
						<span>YouNode</span>
					</AppLink>
					{!narrow && (
						<nav ref={navRef} className='app-nav' aria-label='Primary'>
							{navItems.map(({ href, label, icon: Icon, current }) => (
								<AppLink key={href} href={href} current={current} onNavigate={go}>
									<Icon aria-hidden='true' />
									<span>{label}</span>
								</AppLink>
							))}
						</nav>
					)}
					<div className='app-header-actions'>
						<ConnectionStatus />
						{narrow && (
							<button
								ref={drawerButton}
								className='icon-button ghost'
								type='button'
								aria-label='Open a tool beside this page'
								data-tooltip='Open a tool'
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
				<SidePanelSplit split={split} className='app-split' paneId={PANEL_ID} label='Resize tool panel' pane={narrow ? null : toolPanel}>
					{/* Keyed by path: each page mounts fresh. The panel lives outside it and survives in-app navigation. */}
					<main id='main' className='app-main' key={location.pathname}>
						<ShellNavigationContext.Provider value={go}>
							<PageErrorBoundary resetKey={location.pathname}>
								<Suspense fallback={<PageLoading />}>
									<Outlet />
								</Suspense>
							</PageErrorBoundary>
						</ShellNavigationContext.Provider>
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
			{narrow && (
				<Sheet
					open={Boolean(toolPanel)}
					label={`${shownTool?.label ?? 'Tool'} sheet`}
					snap={sheetSnap}
					onSnap={setSheetSnap}
					onClose={closeToolPanel}>
					{toolPanel}
				</Sheet>
			)}
			{narrow && <MobileTabBar items={navItems} hidden={typing || Boolean(toolPanel)} onNavigate={go} />}
		</div>
	);
}
