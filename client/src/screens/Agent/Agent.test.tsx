import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast, Toaster } from 'react-hot-toast';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CapabilitiesProvider } from '../../context/CapabilitiesContext';
import { DialogProvider } from '../../components/Dialog/DialogContext';
import { agentApi, contextApi, type LocalStatus } from '../../utils/api_request/agent';
import { clipboardApi } from '../../utils/api_request/clipboard';
import Agent from './Agent';

vi.mock('../../utils/api_request/agent', () => ({
	agentApi: {
		status: vi.fn(),
		files: vi.fn(),
		localStatus: vi.fn(),
		ragStatus: vi.fn(),
		ask: vi.fn(),
		localChat: vi.fn(),
		localAction: vi.fn(),
		localLogs: vi.fn(),
		summarize: vi.fn(),
		tags: vi.fn(),
		ragAction: vi.fn(),
	},
	contextApi: { preview: vi.fn() },
}));
vi.mock('../../utils/api_request/clipboard', () => ({ clipboardApi: { folders: vi.fn() } }));

const ALL_ON = { localAI: true, rag: true, memoryOptimization: true, agent: true };
const READY: LocalStatus = {
	engineAvailable: true,
	engineVersion: 'b1234',
	models: [{ id: 'local-model', name: 'Local model', installed: true }],
	activeModel: 'local-model',
	loaded: true,
	inferenceReady: true,
	availableMemoryMb: 2048,
};

const renderAgent = () =>
	render(
		<CapabilitiesProvider value={ALL_ON}>
			<DialogProvider>
				<Toaster />
				<Agent />
			</DialogProvider>
		</CapabilitiesProvider>,
	);
const useLocal = () => {
	window.localStorage.setItem('myforever-agent-model-selection', 'local:local-model');
	window.localStorage.setItem('myforever-agent-provider', 'local');
};

describe('Agent', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		toast.remove();
		window.localStorage.clear();
		vi.mocked(agentApi.status).mockResolvedValue({ configured: true, models: [{ id: 'remote', label: 'Remote model' }] });
		vi.mocked(agentApi.files).mockResolvedValue({ items: [{ path: 'notes.txt', name: 'notes.txt', indexable: true, tags: ['work'] }] });
		vi.mocked(agentApi.localStatus).mockResolvedValue(READY);
		vi.mocked(agentApi.ragStatus).mockResolvedValue({ documents: [], job: { running: false } });
		vi.mocked(agentApi.ask).mockResolvedValue({ answer: 'Answer text', sources: [{ path: 'notes.txt' }] });
		vi.mocked(agentApi.localAction).mockResolvedValue({});
		vi.mocked(agentApi.localLogs).mockResolvedValue({ lines: ['llama: ready'] });
		vi.mocked(clipboardApi.folders).mockResolvedValue({ folders: [], maxFolders: 100 });
	});

	it('keeps a running log of questions and answers', async () => {
		const user = userEvent.setup();
		renderAgent();
		expect(await screen.findAllByText('notes.txt')).not.toHaveLength(0);
		const box = screen.getByRole('textbox', { name: 'Ask the agent' });
		await user.type(box, 'First question');
		await user.click(screen.getByRole('button', { name: 'Ask' }));
		expect(await screen.findByText('Answer text')).toBeInTheDocument();
		vi.mocked(agentApi.ask).mockResolvedValueOnce({ answer: 'Second answer' });
		await user.type(box, 'Second question');
		await user.click(screen.getByRole('button', { name: 'Ask' }));
		expect(await screen.findByText('Second answer')).toBeInTheDocument();
		const log = screen.getByRole('log', { name: 'Agent conversation' });
		expect(within(log).getByText('First question')).toBeInTheDocument();
		expect(within(log).getByText('Answer text')).toBeInTheDocument();
		expect(agentApi.ask).toHaveBeenCalledWith({ question: 'First question', model: 'remote', selected: [] }, expect.any(AbortSignal));
	});

	it('enforces the six-file selection limit', async () => {
		const user = userEvent.setup();
		vi.mocked(agentApi.files).mockResolvedValue({
			items: Array.from({ length: 7 }, (_, i) => ({ path: `f${i}.txt`, name: `f${i}.txt`, indexable: true })),
		});
		renderAgent();
		const boxes = await within(await screen.findByRole('list', { name: 'Agent files' })).findAllByRole('checkbox');
		for (const box of boxes) await user.click(box);
		await waitFor(() => expect(screen.getByText('Select up to six files.')).toBeInTheDocument());
		expect(screen.getByText('6/6 files selected · 0/3 images')).toBeInTheDocument();
	});

	it('shows a loading state, then an empty state when there are no files', async () => {
		vi.mocked(agentApi.files).mockResolvedValueOnce({ items: [] });
		renderAgent();
		expect(screen.getByText('Loading files and model configuration…')).toBeInTheDocument();
		expect(await screen.findByText('No matching files.')).toBeInTheDocument();
	});

	it('shows backend loading failures with Retry and blocks asking', async () => {
		vi.mocked(agentApi.status).mockRejectedValueOnce(new Error('Request failed (401)'));
		renderAgent();
		expect(await screen.findByText('Request failed (401)')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Ask' })).toBeDisabled();
		await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
		await waitFor(() => expect(screen.queryByText('Request failed (401)')).not.toBeInTheDocument());
		expect(agentApi.status).toHaveBeenCalledTimes(2);
	});

	it('prevents sending to a local model until it is ready and offers Load model', async () => {
		useLocal();
		vi.mocked(agentApi.localStatus).mockResolvedValue({ ...READY, activeModel: '', loaded: false, inferenceReady: false });
		const user = userEvent.setup();
		renderAgent();
		expect(await screen.findAllByText('Installed · not loaded')).not.toHaveLength(0);
		await user.type(screen.getByRole('textbox', { name: 'Ask the agent' }), 'Question');
		await user.click(screen.getByRole('button', { name: 'Ask' }));
		const loadButtons = await screen.findAllByRole('button', { name: 'Load model' });
		expect(loadButtons).toHaveLength(2);
		expect(agentApi.localChat).not.toHaveBeenCalled();
		await user.click(loadButtons[0]);
		expect(agentApi.localAction).toHaveBeenCalledWith('models/activate', { model: 'local-model' });
	});

	it('regression: switching provider neither refetches nor flips back, and picks a model for the new provider', async () => {
		const user = userEvent.setup();
		renderAgent();
		const select = await screen.findByRole('combobox', { name: 'Agent model' });
		await waitFor(() => expect(select).toHaveValue('remote'));
		await user.click(screen.getByRole('radio', { name: /Local AI/ }));
		expect(screen.getByRole('radio', { name: /Local AI/ })).toHaveAttribute('aria-checked', 'true');
		expect(screen.getByRole('combobox', { name: 'Agent model' })).toHaveValue('local-model');
		expect(agentApi.status).toHaveBeenCalledTimes(1);
		expect(agentApi.files).toHaveBeenCalledTimes(1);
		expect(window.localStorage.getItem('myforever-agent-provider')).toBe('local');
		expect(window.localStorage.getItem('myforever-agent-model-selection')).toBe('local:local-model');
		await user.click(screen.getByRole('radio', { name: /OpenRouter/ }));
		expect(screen.getByRole('combobox', { name: 'Agent model' })).toHaveValue('remote');
	});

	it('regression: Optimize keeps the local status and shows a separate report', async () => {
		useLocal();
		vi.mocked(agentApi.localAction).mockResolvedValue({
			before: { availableMemoryMb: 900 },
			after: { availableMemoryMb: 1200 },
			availableMemoryChangeMb: 300,
			noModelWasLoaded: false,
			modelUnloaded: false,
		});
		vi.mocked(agentApi.localStatus)
			.mockResolvedValueOnce(READY)
			.mockReturnValueOnce(new Promise(() => {}));
		const user = userEvent.setup();
		renderAgent();
		await user.click(await screen.findByRole('button', { name: 'Optimize memory' }));
		expect(await screen.findByText(/Available RAM changed by \+300 MiB/)).toBeInTheDocument();
		expect(screen.getAllByText('Ready')).not.toHaveLength(0);
		expect(screen.getByText('b1234')).toBeInTheDocument();
	});

	it('regression: cancelling a download does nothing and leaves no stale message', async () => {
		useLocal();
		vi.mocked(agentApi.localStatus).mockResolvedValue({
			...READY,
			models: [{ id: 'local-model', name: 'Local model', installed: false }],
			activeModel: '',
			inferenceReady: false,
		});
		const user = userEvent.setup();
		renderAgent();
		await user.click(await screen.findByRole('button', { name: 'Download' }));
		const dialog = await screen.findByRole('dialog', { name: 'Download Local model?' });
		await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
		expect(agentApi.localAction).not.toHaveBeenCalled();
		expect(screen.queryByText(/download started|starting model download/i)).not.toBeInTheDocument();
	});

	it('regression: local logs open in a modal instead of window.alert', async () => {
		useLocal();
		const alert = vi.spyOn(window, 'alert').mockImplementation(() => undefined);
		const user = userEvent.setup();
		renderAgent();
		await user.click(await screen.findByRole('button', { name: 'Logs' }));
		const dialog = await screen.findByRole('dialog', { name: 'Local inference logs' });
		expect(within(dialog).getByText('llama: ready')).toBeInTheDocument();
		expect(alert).not.toHaveBeenCalled();
	});

	it('regression: PDF summary only appears for selected PDFs, uses the task field and checks readiness', async () => {
		useLocal();
		const prompt = vi.spyOn(window, 'prompt');
		vi.mocked(agentApi.files).mockResolvedValue({
			items: [
				{ path: 'notes.txt', name: 'notes.txt', indexable: true },
				{ path: 'report.pdf', name: 'report.pdf', indexable: true },
			],
		});
		vi.mocked(agentApi.summarize).mockResolvedValue({ answer: 'Summary body', chunks: 2 });
		const user = userEvent.setup();
		renderAgent();
		await user.click(await screen.findByRole('checkbox', { name: /notes\.txt/ }));
		expect(screen.queryByRole('button', { name: 'Summarize PDF' })).not.toBeInTheDocument();
		await user.click(screen.getByRole('checkbox', { name: /report\.pdf/ }));
		await user.selectOptions(screen.getByRole('combobox', { name: 'Summary type' }), 'key-points');
		await user.click(screen.getByRole('button', { name: 'Summarize PDF' }));
		expect(await screen.findByText('Summary body')).toBeInTheDocument();
		expect(agentApi.summarize).toHaveBeenCalledWith({ path: 'report.pdf', task: 'key-points' }, expect.any(AbortSignal));
		expect(prompt).not.toHaveBeenCalled();
	});

	it('regression: PDF summary is blocked while the local model is not loaded', async () => {
		useLocal();
		vi.mocked(agentApi.localStatus).mockResolvedValue({ ...READY, activeModel: '', inferenceReady: false, loaded: false });
		vi.mocked(agentApi.files).mockResolvedValue({ items: [{ path: 'report.pdf', name: 'report.pdf', indexable: true }] });
		const user = userEvent.setup();
		renderAgent();
		await user.click(await screen.findByRole('checkbox', { name: /report\.pdf/ }));
		await user.click(screen.getByRole('button', { name: 'Summarize PDF' }));
		expect(await screen.findByText(/isn’t loaded yet/)).toBeInTheDocument();
		expect(agentApi.summarize).not.toHaveBeenCalled();
	});

	it('shows real load stages while a model loads', async () => {
		useLocal();
		vi.mocked(agentApi.localStatus)
			.mockResolvedValueOnce({ ...READY, activeModel: '', inferenceReady: false, loaded: false })
			.mockResolvedValue({
				...READY,
				activeModel: '',
				inferenceReady: false,
				loaded: false,
				loadState: { loading: true, model: 'local-model', stage: 'checking_memory' },
			});
		vi.mocked(agentApi.localAction).mockReturnValue(new Promise(() => {}));
		const user = userEvent.setup();
		renderAgent();
		await user.click(await screen.findByRole('button', { name: 'Load model' }));
		expect(await screen.findByText('Checking available RAM for Local model · 2048 MiB available')).toBeInTheDocument();
	});

	it('shows recovery diagnostics when loading fails and retries', async () => {
		useLocal();
		const notReady = { ...READY, activeModel: '', inferenceReady: false, loaded: false };
		vi.mocked(agentApi.localStatus).mockResolvedValue(notReady);
		const failure = Object.assign(new Error('Not enough memory to load the model.'), {
			payload: { diagnostics: { availableMemoryMb: 300, minimumAvailableMb: 900, recommendedAction: 'Close other apps.' } },
		});
		vi.mocked(agentApi.localAction).mockRejectedValueOnce(failure);
		const user = userEvent.setup();
		renderAgent();
		await user.click(await screen.findByRole('button', { name: 'Load model' }));
		expect(await screen.findByText('Model loading failed')).toBeInTheDocument();
		expect(screen.getByText(/Available RAM: 300 MiB\. Safety threshold: 900 MiB\./)).toBeInTheDocument();
		expect(screen.getByText('Close other apps.')).toBeInTheDocument();
		await user.click(screen.getByRole('button', { name: 'Retry loading' }));
		expect(agentApi.localAction).toHaveBeenLastCalledWith('models/activate', { model: 'local-model' });
	});
	it('sends @clipboard mentions from the Agent composer, with a preview only for OpenRouter', async () => {
		vi.mocked(contextApi.preview).mockResolvedValue({ items: [{ id: 2, title: 'Notes', pinned: true, secrets: 0 }], matched: 1 });
		vi.mocked(agentApi.ask).mockResolvedValueOnce({
			answer: 'From the clipboard',
			sources: [{ kind: 'clipboard', id: 2, name: 'Notes' }],
		});
		const user = userEvent.setup();
		renderAgent();
		const box = await screen.findByRole('textbox', { name: 'Ask the agent' });
		await user.type(box, 'summarise @');
		await user.click(await screen.findByRole('option', { name: 'Clipboard · Pinned' }));
		await user.type(box, 'please');
		await user.click(screen.getByRole('button', { name: 'Ask' }));
		const dialog = await screen.findByRole('dialog', { name: 'Send clipboard text to OpenRouter?' });
		await user.click(within(dialog).getByRole('button', { name: 'Send' }));
		expect(await screen.findByText('From the clipboard')).toBeInTheDocument();
		expect(agentApi.ask).toHaveBeenCalledWith(
			{
				question: 'summarise please',
				model: 'remote',
				selected: [],
				mentions: [{ source: 'clipboard', scope: 'pinned' }],
			},
			expect.any(AbortSignal),
		);
		expect(screen.getByText('Clipboard: Notes')).toBeInTheDocument();
	});

	it('sends @clipboard mentions to the local model without a preview', async () => {
		useLocal();
		vi.mocked(agentApi.localChat).mockResolvedValue({ answer: 'Local answer', sources: [] });
		const user = userEvent.setup();
		renderAgent();
		const box = await screen.findByRole('textbox', { name: 'Ask the agent' });
		await user.type(box, '@clip');
		await user.keyboard('{Enter}');
		await user.type(box, 'what is new?{Enter}');
		expect(await screen.findByText('Local answer')).toBeInTheDocument();
		expect(agentApi.localChat).toHaveBeenCalledWith(
			expect.objectContaining({ mentions: [{ source: 'clipboard', scope: 'all' }] }),
			expect.any(AbortSignal),
		);
		expect(contextApi.preview).not.toHaveBeenCalled();
	});
});
