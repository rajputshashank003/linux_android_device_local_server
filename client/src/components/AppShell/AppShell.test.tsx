import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { useEffect } from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ThemeProvider } from '../../context/ThemeContext';
import { CapabilitiesProvider } from '../../context/CapabilitiesContext';
import { useIsEmbedded } from '../ToolPanel/embedded';
import { TOOL_PANEL_KEY } from '../ToolPanel/useToolPanel';
import { RAIL_PIN_KEY } from '../ToolRail/ToolRail';
import AppShell from './AppShell';

const mounts = vi.hoisted(() => ({ count: {} as Record<string, number> }));

/** Stands in for a screen: titles the tab like Workspace does (unless embedded) and counts its mounts. */
function FakeScreen({ name, title }: { name: string; title?: string }): React.JSX.Element {
	const embedded = useIsEmbedded();
	const location = useLocation();
	useEffect(() => {
		const key = `${name}${embedded ? ':panel' : ':page'}`;
		mounts.count[key] = (mounts.count[key] ?? 0) + 1;
	}, [embedded, name]);
	useEffect(() => {
		if (title && !embedded) document.title = title;
	}, [embedded, title]);
	return (
		<div>
			<p>{`${name} screen${embedded ? ' (embedded)' : ''}`}</p>
			<output>{location.pathname + location.search}</output>
			<Link to='/admin?section=clipboard'>Go to clipboard</Link>
		</div>
	);
}

const SCREENS = (
	<>
		<Route path='/admin' element={<FakeScreen name='workspace' title='Health · YouNode' />} />
		<Route path='/agentic' element={<FakeScreen name='agentic' />} />
		<Route path='/dev' element={<FakeScreen name='terminal' />} />
		<Route path='/host' element={<FakeScreen name='hosting' />} />
	</>
);

function renderAt(path: string) {
	return render(
		<ThemeProvider>
			<CapabilitiesProvider
				value={{ clipboard: true, health: true, databaseExplorer: false, reactAdmin: true, reactHost: true, reactDev: true }}>
				<MemoryRouter initialEntries={[path]}>
					<Routes>
						<Route element={<AppShell panelRoutes={SCREENS} />}>{SCREENS}</Route>
					</Routes>
				</MemoryRouter>
			</CapabilitiesProvider>
		</ThemeProvider>,
	);
}

const railButton = (name: string) => within(screen.getByRole('navigation', { name: 'Open beside' })).getByRole('button', { name });
const panel = (name: string) => screen.findByRole('region', { name: `${name} panel` });
const saved = () => JSON.parse(window.localStorage.getItem(TOOL_PANEL_KEY) ?? 'null');

function mockNarrow(narrow: boolean) {
	vi.spyOn(window, 'matchMedia').mockImplementation(
		(query: string) =>
			({
				matches: narrow && query.includes('760px'),
				media: query,
				addEventListener: () => undefined,
				removeEventListener: () => undefined,
			}) as unknown as MediaQueryList,
	);
}

describe('AppShell document title', () => {
	beforeEach(() => window.localStorage.clear());

	it('leaves the workspace section title alone (regression: every section showed "Files")', () => {
		renderAt('/admin');
		expect(screen.getByText('workspace screen')).toBeInTheDocument();
		expect(document.title).toBe('Health · YouNode');
	});

	it('titles fixed routes itself', () => {
		renderAt('/dev');
		expect(document.title).toBe('Terminal · YouNode');
	});

	it('marks the current area in the primary navigation, where Files is now Tools', () => {
		renderAt('/dev');
		expect(screen.getByRole('link', { name: /terminal/i })).toHaveAttribute('aria-current', 'page');
		const tools = screen.getByRole('link', { name: 'Tools' });
		expect(tools).toHaveAttribute('href', '/admin');
		expect(screen.queryByRole('link', { name: 'Files' })).not.toBeInTheDocument();
	});

	it('changes page in place when React serves it (no reload)', async () => {
		renderAt('/dev');
		await userEvent.click(screen.getByRole('link', { name: 'Agentic' }));
		expect(await screen.findByText('agentic screen')).toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'Agentic' })).toHaveAttribute('aria-current', 'page');
	});
});

describe('AppShell tool side panel', () => {
	beforeEach(() => {
		window.localStorage.clear();
		mounts.count = {};
		mockNarrow(false);
	});
	afterEach(() => vi.restoreAllMocks());

	it("opens a tool beside the page without remounting the page, and keeps the page's title", async () => {
		renderAt('/dev');
		await userEvent.click(railButton('Open Tools beside this page'));
		const region = await panel('Tools');
		expect(await within(region).findByText('workspace screen (embedded)')).toBeInTheDocument();
		expect(within(region).getByText('Clipboard')).toBeInTheDocument(); // the section is named in the header
		expect(screen.getByText('terminal screen')).toBeInTheDocument();
		expect(mounts.count['terminal:page']).toBe(1);
		expect(document.title).toBe('Terminal · YouNode');
		expect(screen.getByRole('separator', { name: 'Resize tool panel' })).toHaveAttribute('aria-controls', 'tool-panel');
		expect(railButton('Open Tools beside this page')).toHaveAttribute('aria-pressed', 'true');
	});

	it('swaps sides without remounting the tool, and closes from the header', async () => {
		renderAt('/agentic');
		await userEvent.click(railButton('Open Terminal beside this page'));
		const region = await panel('Terminal');
		await within(region).findByText('terminal screen (embedded)');
		const split = region.closest('.side-split') as HTMLElement;
		expect(split).toHaveAttribute('data-side', 'end');
		await userEvent.click(within(region).getByRole('button', { name: 'Move panel to the left' }));
		expect(split).toHaveAttribute('data-side', 'start');
		expect(within(region).getByRole('button', { name: 'Move panel to the right' })).toBeInTheDocument();
		expect(mounts.count['terminal:panel']).toBe(1);
		await userEvent.click(within(region).getByRole('button', { name: 'Close Terminal panel' }));
		expect(screen.queryByRole('region', { name: 'Terminal panel' })).not.toBeInTheDocument();
		expect(screen.queryByRole('separator')).not.toBeInTheDocument();
		expect(saved()).toMatchObject({ tool: null, side: 'start' });
	});

	it('switching tools replaces the open one; the rail close button closes it', async () => {
		renderAt('/agentic');
		await userEvent.click(railButton('Open Terminal beside this page'));
		await panel('Terminal');
		await userEvent.click(railButton('Open Hosting beside this page'));
		expect(await panel('Hosting')).toBeInTheDocument();
		expect(screen.queryByRole('region', { name: 'Terminal panel' })).not.toBeInTheDocument();
		await userEvent.click(railButton('Close Hosting'));
		expect(screen.queryByRole('region', { name: 'Hosting panel' })).not.toBeInTheDocument();
	});

	it('navigates inside the panel with its own router and remembers where it is', async () => {
		renderAt('/agentic');
		await userEvent.click(railButton('Open Tools beside this page'));
		const region = await panel('Tools');
		expect(await within(region).findByText('/admin?section=clipboard')).toBeInTheDocument();
		expect(screen.getByText('/agentic')).toBeInTheDocument(); // the page did not move
		await waitFor(() => expect(saved()).toMatchObject({ tool: 'tools', path: '/admin?section=clipboard' }));
	});

	it('opens Tools beside the workspace page itself, on another section', async () => {
		renderAt('/admin');
		const button = railButton('Open Tools beside this page');
		expect(button).not.toHaveAttribute('aria-disabled');
		await userEvent.click(button);
		const region = await panel('Tools');
		expect(await within(region).findByText('/admin?section=clipboard')).toBeInTheDocument();
		expect(screen.getByText('workspace screen')).toBeInTheDocument();
	});

	it('closes the panel copy of a tool before opening that tool as the page', async () => {
		renderAt('/agentic');
		await userEvent.click(railButton('Open Terminal beside this page'));
		await within(await panel('Terminal')).findByText('terminal screen (embedded)');
		await userEvent.click(screen.getByRole('link', { name: 'Terminal' }));
		expect(await screen.findByText('terminal screen')).toBeInTheDocument();
		expect(screen.queryByRole('region', { name: 'Terminal panel' })).not.toBeInTheDocument();
		expect(screen.queryByText('terminal screen (embedded)')).not.toBeInTheDocument();
	});

	it('restores the open tool, side, location and width after a reload', async () => {
		window.localStorage.setItem(TOOL_PANEL_KEY, JSON.stringify({ tool: 'files', side: 'start', path: '/admin?section=health' }));
		window.localStorage.setItem('myforever-tool-panel-size', JSON.stringify({ size: 612, collapsed: false }));
		renderAt('/agentic');
		const region = await panel('Tools'); // a panel saved by an earlier version as "files" is now Tools
		expect(await within(region).findByText('/admin?section=health')).toBeInTheDocument();
		expect(region.closest('.side-split')).toHaveAttribute('data-side', 'start');
		expect(screen.getByRole('separator')).toHaveAttribute('aria-valuenow', '612');
	});

	it('never opens a tool on its own page, and brings it back elsewhere', async () => {
		window.localStorage.setItem(TOOL_PANEL_KEY, JSON.stringify({ tool: 'terminal', side: 'end', path: '/dev' }));
		const first = renderAt('/dev');
		expect(screen.queryByRole('region', { name: 'Terminal panel' })).not.toBeInTheDocument();
		const own = railButton('Terminal (this page)');
		expect(own).toHaveAttribute('aria-disabled', 'true');
		expect(own).toHaveAttribute('aria-pressed', 'false');
		first.unmount();
		renderAt('/host');
		expect(await panel('Terminal')).toBeInTheDocument();
	});

	it('lists Tools, Agentic, Terminal and Hosting', () => {
		renderAt('/agentic');
		const names = within(screen.getByRole('navigation', { name: 'Open beside' }))
			.getAllByRole('button')
			.map((button) => button.getAttribute('aria-label'));
		expect(names).toEqual([
			'Keep the sidebar open',
			'Open Tools beside this page',
			'Agentic (this page)',
			'Open Terminal beside this page',
			'Open Hosting beside this page',
		]);
	});

	it('persists the pinned rail', async () => {
		const first = renderAt('/agentic');
		const nav = screen.getByRole('navigation', { name: 'Open beside' });
		expect(nav).not.toHaveAttribute('data-pinned');
		await userEvent.click(within(nav).getByRole('button', { name: 'Keep the sidebar open' }));
		expect(nav).toHaveAttribute('data-pinned');
		expect(window.localStorage.getItem(RAIL_PIN_KEY)).toBe('1');
		first.unmount();
		renderAt('/agentic');
		expect(screen.getByRole('navigation', { name: 'Open beside' })).toHaveAttribute('data-pinned');
	});
});

describe('AppShell on narrow screens', () => {
	beforeEach(() => {
		window.localStorage.clear();
		mockNarrow(true);
	});
	afterEach(() => vi.restoreAllMocks());

	it('opens tools from a header drawer into a bottom sheet without a divider', async () => {
		renderAt('/agentic');
		expect(screen.queryByRole('navigation', { name: 'Open beside' })).not.toBeInTheDocument();
		const toggle = screen.getByRole('button', { name: 'Open a tool beside this page' });
		await userEvent.click(toggle);
		expect(toggle).toHaveAttribute('aria-expanded', 'true');
		await userEvent.click(railButton('Open Terminal beside this page'));
		expect(screen.queryByRole('navigation', { name: 'Open beside' })).not.toBeInTheDocument(); // drawer dismissed
		const region = await panel('Terminal');
		expect(screen.getByRole('dialog', { name: 'Terminal sheet' })).toHaveFocus(); // keyboard users land in the sheet
		expect(region).toHaveAttribute('data-overlay');
		expect(screen.getByRole('dialog', { name: 'Terminal sheet' })).toHaveAttribute('data-snap', 'half');
		expect(screen.getByText('agentic screen')).toBeInTheDocument(); // the page stays above the half-height sheet
		expect(screen.queryByRole('separator')).not.toBeInTheDocument();
		expect(within(region).queryByRole('button', { name: /Move panel/ })).not.toBeInTheDocument();
		await userEvent.click(within(region).getByRole('button', { name: 'Close Terminal panel' }));
		expect(screen.queryByRole('region', { name: 'Terminal panel' })).not.toBeInTheDocument();
		expect(toggle).toHaveFocus(); // and back where they came from
	});

	it('does not cover a freshly loaded page with the sheet saved from another page, and keeps it for desktop', () => {
		window.localStorage.setItem(TOOL_PANEL_KEY, JSON.stringify({ tool: 'tools', side: 'end', path: '/admin' }));
		renderAt('/agentic');
		expect(screen.queryByRole('region', { name: 'Tools panel' })).not.toBeInTheDocument();
		expect(saved()).toMatchObject({ tool: 'tools' });
	});

	it('uses a bottom tab bar instead of the header nav, hidden while the keyboard is up or a sheet is open', async () => {
		renderAt('/agentic');
		const bar = screen.getByRole('navigation', { name: 'Primary' });
		expect(bar).toHaveClass('tab-bar');
		expect(within(bar).getByRole('link', { name: 'Agentic' })).toHaveAttribute('aria-current', 'page');
		expect(bar).not.toHaveAttribute('data-hidden');
		// A touch device whose keyboard covers the screen: the bar steps aside, and returns when it closes.
		Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 5 });
		const field = document.createElement('input');
		document.body.append(field);
		act(() => field.focus());
		expect(bar).not.toHaveAttribute('data-hidden'); // focus alone (the terminal's input) keeps it
		const height = window.innerHeight;
		act(() => {
			Object.defineProperty(window, 'innerHeight', { configurable: true, value: height - 300 });
			window.dispatchEvent(new Event('resize'));
		});
		expect(bar).toHaveAttribute('data-hidden');
		act(() => {
			Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
			window.dispatchEvent(new Event('resize'));
		});
		expect(bar).not.toHaveAttribute('data-hidden');
		act(() => field.blur());
		field.remove();
		Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 0 });
		await userEvent.click(screen.getByRole('button', { name: 'Open a tool beside this page' }));
		await userEvent.click(railButton('Open Terminal beside this page'));
		await panel('Terminal');
		expect(bar).toHaveAttribute('data-hidden');
	});

	it('closes the sheet with Escape', async () => {
		renderAt('/agentic');
		await userEvent.click(screen.getByRole('button', { name: 'Open a tool beside this page' }));
		await userEvent.click(railButton('Open Terminal beside this page'));
		await panel('Terminal');
		await userEvent.keyboard('{Escape}');
		expect(screen.queryByRole('region', { name: 'Terminal panel' })).not.toBeInTheDocument();
	});
});
