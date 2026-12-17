import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { CapabilitiesProvider } from '../../context/CapabilitiesContext';
import { ShellNavigationContext } from '../../components/AppShell/ShellNavigation';
import type { Capabilities } from '../../utils/api_request/capabilities';
import Home from './Home';
import { hosting_summary, terminal_summary } from './components/LaunchGrid';

const api = vi.hoisted(() => ({
	snapshot: vi.fn(),
	sessions: vi.fn(),
	list: vi.fn(),
	history: vi.fn(),
	entry: vi.fn(),
}));
vi.mock('../../utils/api_request/health', () => ({ healthApi: { snapshot: api.snapshot } }));
vi.mock('../../utils/api_request/terminal', () => ({ terminalApi: { sessions: api.sessions } }));
vi.mock('../../utils/api_request/hosting', () => ({ hostingApi: { list: api.list } }));
vi.mock('../../utils/api_request/clipboard', () => ({ clipboardApi: { history: api.history, entry: api.entry } }));

const ALL: Capabilities = {
	clipboard: true,
	health: true,
	devTerminal: true,
	hosting: true,
	management: true,
	reactAdmin: true,
	reactHost: true,
	reactDev: true,
};

const clip = (id: number, title: string) => ({
	id,
	title,
	autoTitle: `auto ${id}`,
	preview: '',
	previewStart: 0,
	truncated: false,
	size: 5,
	lines: 1,
	created: new Date().toISOString(),
	updated: null,
	pinned: id === 1,
	pinnedAt: null,
	folderId: null,
	folderName: null,
});

function renderHome(capabilities: Capabilities = ALL, navigate = vi.fn()) {
	render(
		<CapabilitiesProvider value={capabilities}>
			<ShellNavigationContext.Provider value={navigate}>
				<MemoryRouter>
					<Home />
				</MemoryRouter>
			</ShellNavigationContext.Provider>
		</CapabilitiesProvider>,
	);
	return navigate;
}

describe('Home', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		api.snapshot.mockResolvedValue({
			overall: 'ok',
			application: { uptimeSeconds: 7500 },
			tunnel: { state: 'ok', readyConnections: 4 },
			resources: { memoryAvailablePercent: 40, storage: { usedPercent: 52 } },
			model: { activeModel: null },
		});
		api.sessions.mockResolvedValue({
			sessions: [
				{ id: 'a', state: 'running' },
				{ id: 'b', state: 'exited' },
			],
		});
		api.list.mockResolvedValue({
			apps: [
				{ id: 'x', status: 'running' },
				{ id: 'y', status: 'stopped' },
			],
		});
		api.history.mockResolvedValue({ items: [clip(1, 'Wi-Fi password'), clip(2, '')] });
		api.entry.mockResolvedValue({ text: 'secret-text' });
	});

	it('greets, shows live status and what is running in each area', async () => {
		renderHome();
		expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Good|Working late/);
		const status = screen.getByRole('list', { name: 'Device status' });
		await waitFor(() => expect(within(status).getByText('Up 2 h 5 min')).toBeInTheDocument());
		expect(within(status).getByText('60%')).toBeInTheDocument();
		expect(within(status).getByText('52%')).toBeInTheDocument();
		expect(within(status).getByText('4 links')).toBeInTheDocument();
		expect(within(status).getByText('Not loaded')).toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'Terminal: 1 shell running' })).toHaveAttribute('href', '/dev');
		expect(screen.getByRole('link', { name: 'Hosting: 1 of 2 apps running' })).toHaveAttribute('href', '/host');
		expect(screen.getByText('Wi-Fi password')).toBeInTheDocument();
		expect(screen.getByText('auto 2')).toBeInTheDocument(); // no custom title: the automatic one
	});

	it('hands an Ask bar request to Agentic as a draft, kept out of the URL', async () => {
		const navigate = renderHome();
		const user = userEvent.setup();
		await user.click(screen.getByRole('button', { name: 'Write a command' }));
		const field = screen.getByRole('textbox', { name: 'Ask the agent' });
		expect(field).toHaveFocus();
		await user.type(field, 'lists big files{Enter}');
		expect(window.sessionStorage.getItem('myforever-agentic-draft')).toBe('Write a shell command that lists big files');
		expect(navigate).toHaveBeenCalledWith('/agentic');
		window.sessionStorage.clear();
	});

	it('an empty Ask bar does not navigate', async () => {
		const navigate = renderHome();
		await userEvent.click(screen.getByRole('button', { name: 'Open in Agentic Chat' }));
		expect(navigate).not.toHaveBeenCalled();
		expect(screen.getByRole('textbox', { name: 'Ask the agent' })).toHaveFocus();
	});

	it('the device brief lists what needs attention from live status', async () => {
		renderHome();
		const brief = screen.getByRole('region', { name: 'Device brief' });
		expect(await within(brief).findByText('1 app stopped')).toBeInTheDocument();
		expect(within(brief).getByText('Local model is off')).toBeInTheDocument();
		expect(within(brief).getByRole('link', { name: 'Open deployments: 1 app stopped' })).toHaveAttribute('href', '/host/existing');
	});

	it('changes page in place through the shell', async () => {
		const navigate = renderHome();
		await userEvent.click(screen.getByRole('link', { name: /^Agentic:/ }));
		expect(navigate).toHaveBeenCalledWith('/agentic');
	});

	it('copies a clipboard entry with its full text', async () => {
		const write = vi.fn().mockResolvedValue(undefined);
		Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true });
		renderHome();
		await userEvent.click(await screen.findByRole('button', { name: 'Copy "Wi-Fi password"' }));
		expect(api.entry).toHaveBeenCalledWith(1);
		expect(write).toHaveBeenCalledWith('secret-text');
		expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
	});

	it('starts the clipboard write during the tap where ClipboardItem exists (iOS Safari)', async () => {
		const write = vi.fn().mockResolvedValue(undefined);
		const items: Array<Record<string, Promise<Blob>>> = [];
		class FakeItem {
			constructor(data: Record<string, Promise<Blob>>) {
				items.push(data);
			}
		}
		vi.stubGlobal('ClipboardItem', FakeItem);
		Object.defineProperty(navigator, 'clipboard', { value: { write, writeText: vi.fn() }, configurable: true });
		renderHome();
		await userEvent.click(await screen.findByRole('button', { name: 'Copy "Wi-Fi password"' }));
		expect(write).toHaveBeenCalledTimes(1);
		const blob = await items[0]['text/plain'];
		const text = await new Promise<string>((resolve) => {
			const reader = new FileReader();
			reader.onload = () => resolve(String(reader.result));
			reader.readAsText(blob);
		});
		expect(text).toBe('secret-text');
		expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
		vi.unstubAllGlobals();
	});

	it('shows a loader, not the empty state, while the clipboard loads; then an error with Retry', async () => {
		let fail: (error: Error) => void = () => undefined;
		api.history.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
		renderHome();
		expect(screen.getByRole('list', { name: 'Loading recent clipboard' })).toBeInTheDocument();
		expect(screen.queryByText(/Copied text you save shows up here/)).not.toBeInTheDocument();
		fail(new Error('offline'));
		expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the clipboard.');
		await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
		expect(await screen.findByRole('button', { name: 'Copy "Wi-Fi password"' })).toBeInTheDocument();
		expect(screen.queryByRole('alert')).not.toBeInTheDocument();
	});

	it('leaves out areas whose feature is off and does not call their APIs', async () => {
		renderHome({ ...ALL, devTerminal: false, hosting: false, clipboard: false });
		await waitFor(() => expect(api.snapshot).toHaveBeenCalled());
		expect(screen.queryByRole('link', { name: /^Terminal:/ })).not.toBeInTheDocument();
		expect(screen.queryByRole('link', { name: /^Hosting:/ })).not.toBeInTheDocument();
		expect(screen.queryByText('Recent clipboard')).not.toBeInTheDocument();
		expect(api.sessions).not.toHaveBeenCalled();
		expect(api.list).not.toHaveBeenCalled();
		expect(api.history).not.toHaveBeenCalled();
	});

	it('still renders when every request fails', async () => {
		api.snapshot.mockRejectedValue(new Error('down'));
		api.sessions.mockRejectedValue(new Error('down'));
		api.list.mockRejectedValue(new Error('down'));
		api.history.mockRejectedValue(new Error('down'));
		renderHome();
		const status = screen.getByRole('list', { name: 'Device status' });
		await waitFor(() => expect(status).toHaveAttribute('aria-busy', 'false'));
		expect(screen.getByRole('link', { name: 'Terminal: Shells on this device' })).toBeInTheDocument();
		expect(screen.getByRole('alert')).toHaveTextContent('Could not load the clipboard.'); // not a misleading empty state
	});
});

describe('launch summaries', () => {
	it('describe what is running', () => {
		expect(terminal_summary(null)).toBe('Shells on this device');
		expect(terminal_summary([])).toBe('No shells running');
		expect(
			terminal_summary([
				{ id: 'a', state: 'running' },
				{ id: 'b', state: 'running' },
			]),
		).toBe('2 shells running');
		expect(hosting_summary(null)).toBe('Deploy and run apps');
		expect(hosting_summary([])).toBe('No apps yet');
		expect(hosting_summary([{ id: 'a', status: 'running' }])).toBe('1 of 1 app running');
	});
});
