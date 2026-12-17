import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { DialogProvider } from '../../components/Dialog/DialogContext';
import { EmbeddedContext, TOOL_PANEL_ATTR } from '../../components/ToolPanel/embedded';
import { CapabilitiesProvider } from '../../context/CapabilitiesContext';
import type { Capabilities } from '../../utils/api_request/capabilities';
import Workspace, { remember_section } from './Workspace';

const files = vi.hoisted(() => ({
	list: vi.fn(),
	search: vi.fn(),
	mkdir: vi.fn(),
	rename: vi.fn(),
	move: vi.fn(),
	remove: vi.fn(),
	upload: vi.fn(),
	readText: vi.fn(),
	downloadUrl: (path: string) => `/download?path=${encodeURIComponent(path)}`,
	previewUrl: (path: string) => `/preview?path=${encodeURIComponent(path)}`,
	zipUrl: (path: string) => `/zip?path=${encodeURIComponent(path)}`,
}));
vi.mock('../../utils/api_request/files', () => ({ filesApi: files }));
vi.mock('../Agent/Agent', () => ({ default: () => <p>agent section</p> }));
vi.mock('../Database/Database', () => ({ default: () => <p>database section</p> }));
vi.mock('../System/Health', () => ({ default: () => <p>health section</p> }));
vi.mock('../System/Logs', () => ({ default: () => <p>logs section</p> }));
vi.mock('../System/DirectHosting', () => ({ default: () => <p>direct section</p> }));

const ALL: Capabilities = {
	management: true,
	preview: true,
	zip: true,
	clipboard: true,
	chat: true,
	agent: true,
	health: true,
	logs: true,
	directHosting: true,
	databaseExplorer: true,
};

function Where(): React.JSX.Element {
	const location = useLocation();
	return <output data-testid='where'>{location.pathname + location.search}</output>;
}

function renderWorkspace(url = '/admin', capabilities: Capabilities = ALL) {
	return render(
		<CapabilitiesProvider value={capabilities}>
			<DialogProvider>
				<MemoryRouter initialEntries={[url]}>
					<Routes>
						<Route path='/admin' element={<Workspace />} />
					</Routes>
					<Where />
				</MemoryRouter>
			</DialogProvider>
		</CapabilitiesProvider>,
	);
}

const folder = { name: 'docs', path: 'docs', size: null, modified: '2026-12-08T10:00:00Z', folder: true };
const note = { name: 'note.txt', path: 'note.txt', size: 1536, modified: '2026-12-08T10:00:00Z', folder: false };

describe('Workspace files', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		files.list.mockImplementation(async (path: string) => ({
			path,
			items: path ? [{ ...note, path: `${path}/note.txt` }] : [folder, note],
		}));
		files.search.mockResolvedValue({ items: [{ ...folder, path: 'a/docs' }] });
	});

	it('formats sizes and offers ZIP for folders and Move for files', async () => {
		renderWorkspace();
		expect(await screen.findByRole('button', { name: 'note.txt' })).toBeInTheDocument();
		expect(screen.getAllByText('1.5 KB').length).toBeGreaterThan(0);
		expect(screen.getByRole('link', { name: 'Download ZIP docs' })).toHaveAttribute('href', '/zip?path=docs');
		expect(screen.getByRole('button', { name: 'Move note.txt' })).toBeInTheDocument();
		expect(screen.getByText('2 items')).toBeInTheDocument();
	});

	it('pushes folder navigation into history (regression: replace broke Back)', async () => {
		renderWorkspace();
		await userEvent.click(await screen.findByRole('button', { name: 'docs' }));
		await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/admin?path=docs'));
		expect(files.list).toHaveBeenLastCalledWith('docs');
	});

	it('clears the search when a folder is opened from results (regression)', async () => {
		renderWorkspace();
		await screen.findByRole('button', { name: 'docs' });
		await userEvent.type(screen.getByRole('searchbox'), 'doc');
		await waitFor(() => expect(files.search).toHaveBeenCalled(), { timeout: 2000 });
		await waitFor(() => expect(screen.queryByRole('button', { name: 'note.txt' })).not.toBeInTheDocument());
		await userEvent.click(screen.getByRole('button', { name: 'docs' }));
		await waitFor(() => expect(screen.getByRole('searchbox')).toHaveValue(''));
		expect(screen.getByTestId('where')).toHaveTextContent('path=a%2Fdocs');
	});

	it('distinguishes an empty search from an empty folder', async () => {
		files.search.mockResolvedValue({ items: [] });
		renderWorkspace();
		await screen.findByRole('button', { name: 'docs' });
		await userEvent.type(screen.getByRole('searchbox'), 'zzz');
		expect(await screen.findByText('No matches')).toBeInTheDocument();
	});

	it('hides management and zip controls when capabilities disable them', async () => {
		renderWorkspace('/admin', { preview: true });
		await screen.findByRole('button', { name: 'note.txt' });
		expect(screen.queryByRole('button', { name: 'New folder' })).not.toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'Upload files' })).not.toBeInTheDocument();
		expect(screen.queryByRole('link', { name: 'Download ZIP docs' })).not.toBeInTheDocument();
		expect(screen.queryByRole('link', { name: /chat/i })).not.toBeInTheDocument();
	});

	it('creates a folder through the in-page dialog', async () => {
		files.mkdir.mockResolvedValue({});
		renderWorkspace();
		await userEvent.click(await screen.findByRole('button', { name: 'New folder' }));
		await userEvent.type(screen.getByRole('textbox', { name: 'Folder name' }), 'photos{Enter}');
		await waitFor(() => expect(files.mkdir).toHaveBeenCalledWith('', 'photos'));
	});

	it('deletes only after confirmation', async () => {
		files.remove.mockResolvedValue({});
		renderWorkspace();
		await userEvent.click(await screen.findByRole('button', { name: 'Delete note.txt' }));
		const dialog = screen.getByRole('dialog', { name: 'Delete file?' });
		await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
		await waitFor(() => expect(files.remove).toHaveBeenCalledWith('note.txt'));
	});

	it('opens a text preview and closes it with Escape', async () => {
		files.readText.mockResolvedValue('hello world');
		renderWorkspace();
		await userEvent.click(await screen.findByRole('button', { name: 'note.txt' }));
		expect(await screen.findByText('hello world')).toBeInTheDocument();
		await userEvent.keyboard('{Escape}');
		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
	});

	it('shows an error with retry when listing fails', async () => {
		files.list.mockRejectedValueOnce(new Error('disk offline'));
		renderWorkspace();
		expect(await screen.findByRole('alert')).toHaveTextContent('disk offline');
		await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
		expect(await screen.findByRole('button', { name: 'note.txt' })).toBeInTheDocument();
	});

	it('renders other sections from ?section=', async () => {
		renderWorkspace('/admin?section=health');
		expect(screen.getByRole('heading', { name: 'Health', level: 1 })).toBeInTheDocument();
		expect(screen.getByText('health section')).toBeInTheDocument();
	});
	it('keeps recent sections mounted but hidden, so switching back does not reload them', async () => {
		renderWorkspace('/admin');
		await screen.findByText('note.txt');
		expect(files.list).toHaveBeenCalledTimes(1);
		await userEvent.click(screen.getByRole('link', { name: /Health/ }));
		expect(screen.getByText('health section')).toBeVisible();
		expect(screen.getByText('note.txt')).not.toBeVisible(); // still mounted, hidden
		await userEvent.click(screen.getByRole('link', { name: /Files/ }));
		expect(screen.getByText('note.txt')).toBeVisible();
		expect(screen.getByText('health section')).not.toBeVisible();
		expect(files.list).toHaveBeenCalledTimes(1); // no refetch
	});

	it('a hidden Files section leaves the / shortcut to the visible page', async () => {
		renderWorkspace('/admin');
		await screen.findByText('note.txt');
		await userEvent.click(screen.getByRole('link', { name: /Health/ }));
		await userEvent.keyboard('/');
		expect(screen.getByRole('searchbox', { name: 'Search files', hidden: true })).not.toHaveFocus();
	});
});

describe('remember_section', () => {
	it('keeps the current section first and at most the limit', () => {
		expect(remember_section([], 'files')).toEqual(['files']);
		expect(remember_section(['files'], 'health')).toEqual(['health', 'files']);
		expect(remember_section(['health', 'files'], 'files')).toEqual(['files', 'health']);
		expect(remember_section(['c', 'b', 'a'], 'd')).toEqual(['d', 'c', 'b']);
	});
});

describe('Workspace embedded in the tool side panel', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		files.list.mockResolvedValue({ path: '', items: [note] });
	});

	function renderPageAndPanel() {
		const panelProps = { [TOOL_PANEL_ATTR]: 'files' };
		return render(
			<CapabilitiesProvider value={ALL}>
				<DialogProvider>
					<div data-testid='page'>
						<MemoryRouter initialEntries={['/admin?section=files']}>
							<Workspace />
						</MemoryRouter>
					</div>
					<section data-testid='panel' {...panelProps}>
						<EmbeddedContext.Provider value={true}>
							<MemoryRouter initialEntries={['/admin']}>
								<Workspace />
							</MemoryRouter>
						</EmbeddedContext.Provider>
					</section>
				</DialogProvider>
			</CapabilitiesProvider>,
		);
	}

	it('does not change the tab title', async () => {
		document.title = 'Terminal · YouNode';
		render(
			<CapabilitiesProvider value={ALL}>
				<EmbeddedContext.Provider value={true}>
					<MemoryRouter initialEntries={['/admin?section=health']}>
						<Workspace />
					</MemoryRouter>
				</EmbeddedContext.Provider>
			</CapabilitiesProvider>,
		);
		expect(await screen.findByText('health section')).toBeInTheDocument();
		expect(document.title).toBe('Terminal · YouNode');
	});

	it('leaves "/" and Ctrl+K to the page unless focus is inside the panel', async () => {
		renderPageAndPanel();
		const page = within(screen.getByTestId('page'));
		const panel = within(screen.getByTestId('panel'));
		await waitFor(() => expect(panel.getByRole('button', { name: 'note.txt' })).toBeInTheDocument());
		const pageSearch = page.getByRole('searchbox', { name: 'Search files' });
		const panelSearch = panel.getByRole('searchbox', { name: 'Search files' });

		await userEvent.keyboard('/');
		expect(pageSearch).toHaveFocus();

		panel.getByRole('button', { name: 'note.txt' }).focus();
		await userEvent.keyboard('{Control>}k{/Control}');
		expect(panelSearch).toHaveFocus();

		page.getByRole('button', { name: 'note.txt' }).focus();
		await userEvent.keyboard('{Control>}k{/Control}');
		expect(pageSearch).toHaveFocus();
	});
});
