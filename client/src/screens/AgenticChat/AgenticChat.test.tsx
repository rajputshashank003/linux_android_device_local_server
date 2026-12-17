import { render, screen, waitFor, within } from '@testing-library/react';
import { CapabilitiesProvider } from '../../context/CapabilitiesContext';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { toast, Toaster } from 'react-hot-toast';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DialogProvider } from '../../components/Dialog/DialogContext';
import { agentApi, agenticApi, contextApi, type AgentConfig, type LocalStatus } from '../../utils/api_request/agent';
import { clipboardApi } from '../../utils/api_request/clipboard';
import AgenticChat from './AgenticChat';

vi.mock('../../utils/api_request/agent', () => ({
	agentApi: {
		status: vi.fn(),
		localStatus: vi.fn(),
		files: vi.fn(),
		localAction: vi.fn(),
		localLogs: vi.fn(),
		memoryMetrics: vi.fn(),
	},
	agenticApi: {
		conversations: vi.fn(),
		conversation: vi.fn(),
		create: vi.fn(),
		rename: vi.fn(),
		remove: vi.fn(),
		ask: vi.fn(),
		activity: vi.fn(),
	},
	contextApi: { preview: vi.fn() },
}));
vi.mock('../../utils/api_request/clipboard', () => ({ clipboardApi: { folders: vi.fn() } }));

const CONFIG: AgentConfig = { configured: true, models: [{ id: 'remote-a', label: 'Remote A' }] };
const LOCAL: LocalStatus = {
	engineAvailable: true,
	models: [{ id: 'local-a', name: 'Local A', installed: true }],
	activeModel: 'local-a',
	loaded: true,
	inferenceReady: true,
};

const renderChat = () =>
	render(
		<CapabilitiesProvider value={{ memoryOptimization: true }}>
			<MemoryRouter>
				<DialogProvider>
					<Toaster />
					<AgenticChat />
				</DialogProvider>
			</MemoryRouter>
		</CapabilitiesProvider>,
	);

describe('AgenticChat', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		toast.remove();
		window.localStorage.clear();
		vi.mocked(agentApi.status).mockResolvedValue(CONFIG);
		vi.mocked(agentApi.localStatus).mockResolvedValue(LOCAL);
		vi.mocked(agentApi.files).mockResolvedValue({ items: [{ path: 'notes.txt', name: 'notes.txt', indexable: true }] });
		vi.mocked(agentApi.memoryMetrics).mockResolvedValue({
			timestamp: '2026-12-08T10:00:00Z',
			system: { usagePercent: 63, totalBytes: 4e9 },
		});
		vi.mocked(agenticApi.conversations).mockResolvedValue({ conversations: [] });
		vi.mocked(agenticApi.conversation).mockResolvedValue({ id: 'c1', title: 'New chat', messages: [] });
		vi.mocked(agenticApi.create).mockResolvedValue({ id: 'c1', title: 'New chat', updated_at: Date.now() / 1000 });
		vi.mocked(agenticApi.ask).mockResolvedValue({ answer: 'world' });
		vi.mocked(clipboardApi.folders).mockResolvedValue({ folders: [{ id: 7, name: 'Work', count: 1, created: null }], maxFolders: 100 });
		vi.mocked(agenticApi.activity).mockResolvedValue({ events: [], cursor: 0, state: 'available', retained: 0 });
	});

	it('renders the greeting, composer and suggestions', async () => {
		renderChat();
		expect(screen.getByRole('heading', { name: 'Agentic Chat', level: 1 })).toBeInTheDocument();
		expect(screen.getByRole('heading', { name: 'What’s on your mind?' })).toBeInTheDocument();
		expect(screen.getByRole('textbox', { name: 'Message' })).toBeInTheDocument();
		expect(await screen.findByText('No saved conversations yet.')).toBeInTheDocument();
		expect(within(screen.getByRole('group', { name: 'Suggestions' })).getAllByRole('button')).toHaveLength(3);
	});

	it('takes a draft handed over from Home into the composer without sending it', async () => {
		window.sessionStorage.setItem('myforever-agentic-draft', 'Plan my day');
		renderChat();
		const box = screen.getByRole('textbox', { name: 'Message' });
		await waitFor(() => expect(box).toHaveValue('Plan my day'));
		expect(window.sessionStorage.getItem('myforever-agentic-draft')).toBeNull();
		await screen.findByText('No saved conversations yet.');
		expect(agenticApi.ask).not.toHaveBeenCalled();
		expect(agenticApi.create).not.toHaveBeenCalled();
	});

	it('creates a conversation, sends, then shows the saved answer', async () => {
		vi.mocked(agenticApi.conversation).mockResolvedValue({
			id: 'c1',
			title: 'New chat',
			messages: [
				{ id: 1, role: 'user', content: 'hello' },
				{ id: 2, role: 'assistant', content: 'world' },
			],
		});
		const user = userEvent.setup();
		renderChat();
		await screen.findByText('No saved conversations yet.');
		const box = screen.getByRole('textbox', { name: 'Message' });
		await user.type(box, 'hello');
		expect(screen.getByText('5/1800')).toBeInTheDocument();
		await user.click(screen.getByRole('button', { name: 'Send' }));
		expect(await screen.findByText('world')).toBeInTheDocument();
		expect(agenticApi.ask).toHaveBeenCalledWith(
			expect.objectContaining({ conversationId: 'c1', question: 'hello', provider: 'openrouter', model: 'remote-a', selected: [] }),
			expect.any(AbortSignal),
		);
		expect(screen.getByRole('button', { name: 'Copy message' })).toBeInTheDocument();
	});

	it('regression: pressing Enter twice while the conversation is being created sends once', async () => {
		let resolveCreate: (value: { id: string; title: string }) => void = () => undefined;
		vi.mocked(agenticApi.create).mockReturnValue(new Promise((resolve) => (resolveCreate = resolve)));
		const user = userEvent.setup();
		renderChat();
		await screen.findByRole('button', { name: /Model: Remote A/ });
		const box = screen.getByRole('textbox', { name: 'Message' });
		await user.type(box, 'hello');
		await user.keyboard('{Enter}');
		await user.keyboard('{Enter}');
		resolveCreate({ id: 'c1', title: 'New chat' });
		await waitFor(() => expect(agenticApi.ask).toHaveBeenCalledTimes(1));
		expect(agenticApi.create).toHaveBeenCalledTimes(1);
	});

	it('regression: Escape closes a conversation menu and returns focus to its trigger', async () => {
		vi.mocked(agenticApi.conversations).mockResolvedValue({
			conversations: [{ id: 'c9', title: 'Trip plan', updated_at: Date.now() / 1000 }],
		});
		const user = userEvent.setup();
		renderChat();
		const trigger = await screen.findByRole('button', { name: 'Options for Trip plan' });
		await user.click(trigger);
		expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeInTheDocument();
		await user.keyboard('{Escape}');
		expect(screen.queryByRole('menuitem', { name: 'Rename' })).not.toBeInTheDocument();
		expect(trigger).toHaveFocus();
	});

	it('regression: the model list is filtered by provider and the provider is persisted', async () => {
		const user = userEvent.setup();
		renderChat();
		await user.click(await screen.findByRole('button', { name: /Model: Remote A/ }));
		const list = screen.getByRole('listbox', { name: 'OpenRouter models' });
		expect(within(list).getByText('Remote A')).toBeInTheDocument();
		expect(within(list).queryByText('Local A')).not.toBeInTheDocument();
		await user.click(screen.getByRole('tab', { name: 'Local AI' }));
		const local = screen.getByRole('listbox', { name: 'Local models' });
		expect(within(local).getByText('Local A')).toBeInTheDocument();
		expect(within(local).queryByText('Remote A')).not.toBeInTheDocument();
		expect(window.localStorage.getItem('myforever-agentic-provider')).toBe('local');
	});

	it('regression: a late status() response does not drop local models', async () => {
		window.localStorage.setItem('myforever-agentic-provider', 'local');
		let resolveStatus: (value: AgentConfig) => void = () => undefined;
		vi.mocked(agentApi.status).mockReturnValue(new Promise((resolve) => (resolveStatus = resolve)));
		const user = userEvent.setup();
		renderChat();
		await screen.findByRole('button', { name: /Model: Local A/ });
		resolveStatus(CONFIG);
		await user.click(screen.getByRole('button', { name: /Model: Local A/ }));
		expect(within(screen.getByRole('listbox', { name: 'Local models' })).getByText('Local A')).toBeInTheDocument();
		await user.click(screen.getByRole('tab', { name: 'OpenRouter' }));
		expect(within(screen.getByRole('listbox', { name: 'OpenRouter models' })).getByText('Remote A')).toBeInTheDocument();
	});

	it('regression: the local action says Unload when the model is loaded and Load when it is not', async () => {
		window.localStorage.setItem('myforever-agentic-provider', 'local');
		vi.mocked(agentApi.localAction).mockResolvedValue({});
		const user = userEvent.setup();
		renderChat();
		await user.click(await screen.findByRole('button', { name: /Model: Local A · Ready/ }));
		expect(screen.queryByRole('button', { name: 'Load model' })).not.toBeInTheDocument();
		vi.mocked(agentApi.localStatus).mockResolvedValue({ ...LOCAL, activeModel: '', loaded: false, inferenceReady: false });
		await user.click(screen.getByRole('button', { name: 'Unload model' }));
		expect(agentApi.localAction).toHaveBeenCalledWith('models/unload');
		expect(await screen.findByRole('button', { name: 'Load model' })).toBeInTheDocument();
	});

	it('regression: rename and delete failures are reported instead of throwing', async () => {
		vi.mocked(agenticApi.conversations).mockResolvedValue({
			conversations: [{ id: 'c9', title: 'Trip plan', updated_at: Date.now() / 1000 }],
		});
		vi.mocked(agenticApi.rename).mockRejectedValue(new Error('boom'));
		vi.mocked(agenticApi.remove).mockRejectedValue(new Error('gone'));
		const user = userEvent.setup();
		renderChat();
		await user.click(await screen.findByRole('button', { name: 'Options for Trip plan' }));
		await user.click(screen.getByRole('menuitem', { name: 'Rename' }));
		const prompt = await screen.findByRole('dialog', { name: 'Rename conversation' });
		const field = within(prompt).getByRole('textbox');
		await user.clear(field);
		await user.type(field, 'Holiday');
		await user.click(within(prompt).getByRole('button', { name: /rename|save|ok/i }));
		expect(await screen.findByText('Rename failed: boom')).toBeInTheDocument();
		await user.click(screen.getByRole('button', { name: 'Options for Trip plan' }));
		await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
		await user.click(within(await screen.findByRole('dialog', { name: 'Delete conversation?' })).getByRole('button', { name: 'Delete' }));
		expect(await screen.findByText('Delete failed: gone')).toBeInTheDocument();
	});

	it('regression: conversations are grouped with relative dates', async () => {
		const now = Date.now() / 1000;
		vi.mocked(agenticApi.conversations).mockResolvedValue({
			conversations: [
				{ id: 'a', title: 'Fresh', updated_at: now },
				{ id: 'b', title: 'Old', updated_at: now - 30 * 86400 },
			],
		});
		renderChat();
		expect(await screen.findByRole('heading', { name: 'Today' })).toBeInTheDocument();
		expect(screen.getByRole('heading', { name: 'Earlier' })).toBeInTheDocument();
		expect(screen.getByText('just now')).toBeInTheDocument();
	});

	it('regression: activity is polled while idle and rendered as a timeline, with RAM metrics', async () => {
		vi.mocked(agenticApi.activity).mockResolvedValue({
			events: [{ id: 5, message: 'Request received', status: 'working', overview: true, requestId: 'r1', level: 'INFO', source: 'api' }],
			cursor: 5,
			state: 'available',
			retained: 1,
		});
		const user = userEvent.setup();
		renderChat();
		await waitFor(() => expect(agenticApi.activity).toHaveBeenCalledWith(expect.any(String), 0));
		expect(await screen.findByRole('button', { name: 'RAM 63% used' })).toBeInTheDocument();
		await user.click(screen.getByRole('button', { name: /Activity/ }));
		const panel = screen.getByRole('region', { name: 'Agent activity' });
		expect(within(panel).getByText('Request received')).toBeInTheDocument();
		expect(panel.textContent).not.toContain('{');
		await user.click(within(panel).getByRole('tab', { name: 'Logs' }));
		expect(within(panel).getByRole('combobox', { name: 'Level' })).toBeInTheDocument();
	});

	it('regression: attachments show as removable pills and are sent as selected paths', async () => {
		const user = userEvent.setup();
		renderChat();
		await screen.findByText('No saved conversations yet.');
		await user.click(screen.getByRole('button', { name: 'Attach shared files' }));
		await user.click(await screen.findByRole('button', { name: /notes\.txt/ }));
		const pills = screen.getByRole('list', { name: 'Attached files' });
		expect(within(pills).getByText('notes.txt')).toBeInTheDocument();
		await user.type(screen.getByRole('textbox', { name: 'Message' }), 'Use it');
		await user.click(screen.getByRole('button', { name: 'Send' }));
		await waitFor(() =>
			expect(agenticApi.ask).toHaveBeenCalledWith(expect.objectContaining({ selected: ['notes.txt'] }), expect.any(AbortSignal)),
		);
	});

	it('regression: sending to an unloaded local model offers Load model in a toast', async () => {
		window.localStorage.setItem('myforever-agentic-provider', 'local');
		vi.mocked(agentApi.localStatus).mockResolvedValue({ ...LOCAL, activeModel: '', loaded: false, inferenceReady: false });
		vi.mocked(agentApi.localAction).mockReturnValue(new Promise(() => {}));
		const user = userEvent.setup();
		renderChat();
		await screen.findByRole('button', { name: /Model: Local A/ });
		await user.type(screen.getByRole('textbox', { name: 'Message' }), 'hi');
		await user.click(screen.getByRole('button', { name: 'Send' }));
		await user.click(await screen.findByRole('button', { name: 'Load model' }));
		expect(agentApi.localAction).toHaveBeenCalledWith('models/activate', { model: 'local-a' });
		expect(agenticApi.ask).not.toHaveBeenCalled();
		// The toast stays with a loader, and Send waits with a spinner; the message stays in the box.
		expect(await screen.findByRole('button', { name: 'Loading…' })).toBeDisabled();
		const send = screen.getByRole('button', { name: 'Send (waiting for the model to load)' });
		expect(send).toHaveAttribute('aria-disabled', 'true'); // focusable, so its label and tooltip explain the wait
		expect(send).toHaveAttribute('aria-busy', 'true');
		await user.click(send);
		expect(agenticApi.ask).not.toHaveBeenCalled();
		expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('hi');
	});

	it('after the model loads, says it is ready and keeps the message for you to send', async () => {
		window.localStorage.setItem('myforever-agentic-provider', 'local');
		const unloaded = { ...LOCAL, activeModel: '', loaded: false, inferenceReady: false };
		vi.mocked(agentApi.localStatus).mockResolvedValue(unloaded);
		let finish: () => void = () => undefined;
		vi.mocked(agentApi.localAction).mockReturnValue(new Promise((resolve) => (finish = () => resolve({}))));
		const user = userEvent.setup();
		renderChat();
		await screen.findByRole('button', { name: /Model: Local A/ });
		await user.type(screen.getByRole('textbox', { name: 'Message' }), 'hi');
		await user.click(screen.getByRole('button', { name: 'Send' }));
		await user.click(await screen.findByRole('button', { name: 'Load model' }));
		vi.mocked(agentApi.localStatus).mockResolvedValue(LOCAL);
		finish();
		expect(await screen.findByText('Local A is ready. Press Send to send your message.')).toBeInTheDocument();
		expect(agenticApi.ask).not.toHaveBeenCalled();
		await waitFor(() => expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled());
		expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('hi');
	});

	it('opens the same local model manager as the Agent tool from the header', async () => {
		window.localStorage.setItem('myforever-agentic-provider', 'local');
		vi.mocked(agentApi.localStatus).mockResolvedValue({ ...LOCAL, activeModel: '', loaded: false, inferenceReady: false });
		vi.mocked(agentApi.localAction).mockReturnValue(new Promise(() => {}));
		const user = userEvent.setup();
		renderChat();
		const toggle = await screen.findByRole('button', { name: /^Model manager: / });
		await user.click(toggle);
		expect(toggle).toHaveAttribute('aria-expanded', 'true');
		const card = screen.getByRole('region', { name: 'Local A' });
		await user.click(within(card).getByRole('button', { name: /Load model/ }));
		expect(agentApi.localAction).toHaveBeenCalledWith('models/activate', { model: 'local-a' });
	});

	it('the Model panel explains cloud models instead of local controls', async () => {
		const user = userEvent.setup();
		renderChat();
		await user.click(await screen.findByRole('button', { name: /^Model manager: / }));
		expect(screen.getByText(/Switch the provider to Local/)).toBeInTheDocument();
	});

	it('shows a failed send with Retry and keeps the draft', async () => {
		vi.mocked(agenticApi.ask).mockRejectedValueOnce(new Error('Provider down'));
		const user = userEvent.setup();
		renderChat();
		await screen.findByText('No saved conversations yet.');
		await user.type(screen.getByRole('textbox', { name: 'Message' }), 'hello');
		await user.click(screen.getByRole('button', { name: 'Send' }));
		expect(await screen.findByText('Provider down')).toBeInTheDocument();
		expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('hello');
		await user.click(screen.getByRole('button', { name: 'Retry' }));
		await waitFor(() => expect(agenticApi.ask).toHaveBeenCalledTimes(2));
	});
	it('adds @clipboard context from the menu and sends it as structured mentions after the cloud preview', async () => {
		vi.mocked(contextApi.preview).mockResolvedValue({
			items: [{ id: 4, title: 'Wi-Fi notes', folder: 'Work', pinned: false, secrets: 1 }],
			matched: 1,
		});
		const user = userEvent.setup();
		renderChat();
		await screen.findByText('No saved conversations yet.');
		const box = screen.getByRole('textbox', { name: 'Message' });
		await user.type(box, 'wifi password? @wo');
		const menu = await screen.findByRole('listbox', { name: 'Context sources' });
		expect(
			within(menu)
				.getAllByRole('option')
				.map((option) => option.textContent),
		).toEqual(['Clipboard · Work']);
		await user.keyboard('{Enter}');
		expect(screen.queryByRole('listbox', { name: 'Context sources' })).not.toBeInTheDocument();
		expect(box).toHaveValue('wifi password? ');
		expect(screen.getByRole('list', { name: 'Added context' })).toHaveTextContent('Clipboard · Work');
		expect(agenticApi.ask).not.toHaveBeenCalled();
		await user.click(screen.getByRole('button', { name: 'Send' }));
		const dialog = await screen.findByRole('dialog', { name: 'Send clipboard text to OpenRouter?' });
		expect(dialog).toHaveTextContent('Wi-Fi notes');
		expect(dialog).toHaveTextContent('1 secret-looking value(s) will be hidden');
		await user.click(within(dialog).getByRole('button', { name: 'Send' }));
		await waitFor(() =>
			expect(agenticApi.ask).toHaveBeenCalledWith(
				expect.objectContaining({ question: 'wifi password?', mentions: [{ source: 'clipboard', scope: 'folder', folderId: 7 }] }),
				expect.any(AbortSignal),
			),
		);
		expect(screen.queryByRole('list', { name: 'Added context' })).not.toBeInTheDocument();
	});

	it('cancelling the cloud preview keeps the draft and mentions and sends nothing', async () => {
		vi.mocked(contextApi.preview).mockResolvedValue({ items: [], matched: 0 });
		const user = userEvent.setup();
		renderChat();
		await screen.findByText('No saved conversations yet.');
		const box = screen.getByRole('textbox', { name: 'Message' });
		await user.type(box, '@');
		await user.click(await screen.findByRole('option', { name: 'Clipboard' }));
		await user.type(box, 'anything new?');
		await user.click(screen.getByRole('button', { name: 'Send' }));
		const dialog = await screen.findByRole('dialog', { name: 'No clipboard entries match' });
		await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
		expect(agenticApi.ask).not.toHaveBeenCalled();
		expect(agenticApi.create).not.toHaveBeenCalled();
		expect(box).toHaveValue('anything new?');
		expect(screen.getByRole('list', { name: 'Added context' })).toHaveTextContent('Clipboard');
	});

	it('the local provider sends mentions without a preview, and Escape closes the menu', async () => {
		window.localStorage.setItem('myforever-agentic-provider', 'local');
		const user = userEvent.setup();
		renderChat();
		await screen.findByText('No saved conversations yet.');
		const box = screen.getByRole('textbox', { name: 'Message' });
		await user.type(box, '@pin');
		expect(await screen.findByRole('option', { name: 'Clipboard · Pinned' })).toBeInTheDocument();
		await user.keyboard('{Escape}');
		expect(screen.queryByRole('listbox', { name: 'Context sources' })).not.toBeInTheDocument();
		await user.clear(box);
		await user.type(box, 'what is pinned @pin');
		await user.keyboard('{Tab}');
		await user.type(box, '{Enter}');
		await waitFor(() =>
			expect(agenticApi.ask).toHaveBeenCalledWith(
				expect.objectContaining({ provider: 'local', mentions: [{ source: 'clipboard', scope: 'pinned' }] }),
				expect.any(AbortSignal),
			),
		);
		expect(contextApi.preview).not.toHaveBeenCalled();
	});
});
