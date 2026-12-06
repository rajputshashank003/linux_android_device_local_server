import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { agentApi } from '../../utils/api_request/agent';
import { Toaster } from 'react-hot-toast';
import Agent from './Agent';

vi.mock('../../utils/api_request/agent', () => ({
	agentApi: {
		status: vi.fn().mockResolvedValue({ configured: true, models: [{ id: 'remote', label: 'Remote model' }] }),
		files: vi.fn().mockResolvedValue({ items: [{ path: 'notes.txt', name: 'notes.txt', indexable: true, tags: ['work'] }] }),
		localStatus: vi.fn().mockResolvedValue({
			engineAvailable: true,
			models: [{ id: 'local-model', name: 'Local model', installed: true }],
			activeModel: 'local-model',
			inferenceReady: true,
		}),
		ragStatus: vi.fn().mockResolvedValue({ documents: [], job: { running: false } }),
		ask: vi.fn().mockResolvedValue({ answer: 'Answer text', sources: [{ path: 'notes.txt' }] }),
		localChat: vi.fn(),
		localAction: vi.fn().mockResolvedValue({}),
		tags: vi.fn().mockResolvedValue({}),
		ragAction: vi.fn().mockResolvedValue({}),
	},
}));

describe('Agent', () => {
	beforeEach(() => {
		window.localStorage.clear();
		vi.mocked(agentApi.status).mockResolvedValue({ configured: true, models: [{ id: 'remote', label: 'Remote model' }] });
		vi.mocked(agentApi.files).mockResolvedValue({ items: [{ path: 'notes.txt', name: 'notes.txt', indexable: true, tags: ['work'] }] });
		vi.mocked(agentApi.localStatus).mockResolvedValue({
			engineAvailable: true,
			models: [{ id: 'local-model', name: 'Local model', installed: true }],
			activeModel: 'local-model',
			inferenceReady: true,
		});
		vi.mocked(agentApi.ragStatus).mockResolvedValue({ documents: [], job: { running: false } });
		vi.mocked(agentApi.ask).mockResolvedValue({ answer: 'Answer text', sources: [{ path: 'notes.txt' }] });
	});
	it('loads real files and submits a question through the agent API', async () => {
		const user = userEvent.setup();
		render(
			<>
				<Toaster />
				<Agent />
			</>,
		);
		expect(await screen.findAllByText('notes.txt')).not.toHaveLength(0);
		await user.type(screen.getByRole('textbox', { name: 'Ask the agent' }), 'Summarize this file');
		await user.click(screen.getByRole('button', { name: 'Ask' }));
		expect(await screen.findByText('Answer text')).toBeInTheDocument();
		expect(agentApi.ask).toHaveBeenCalledWith({ question: 'Summarize this file', model: 'remote', selected: [] });
	});
	it('enforces the six-file selection limit', async () => {
		const user = userEvent.setup();
		vi.mocked(agentApi.files).mockResolvedValue({
			items: Array.from({ length: 7 }, (_, i) => ({ path: `f${i}.txt`, name: `f${i}.txt`, indexable: true })),
		});
		render(
			<>
				<Toaster />
				<Agent />
			</>,
		);
		const boxes = await within(await screen.findByLabelText('Agent files')).findAllByRole('checkbox');
		for (const box of boxes) await user.click(box);
		await waitFor(() => expect(screen.getByText('Select up to six files.')).toBeInTheDocument());
		expect(screen.getByText('6/6 files selected · 0/3 images')).toBeInTheDocument();
	});

	it('shows an explicit loading state while backend requests are pending', () => {
		vi.mocked(agentApi.status).mockReturnValueOnce(new Promise(() => {}));
		render(<Agent />);
		expect(screen.getByText('Loading files and model configuration…')).toBeInTheDocument();
	});
	it('shows an empty state when the backend has no files', async () => {
		vi.mocked(agentApi.files).mockResolvedValueOnce({ items: [] });
		render(<Agent />);
		expect(await screen.findByText('No matching files.')).toBeInTheDocument();
	});
	it('shows backend loading failures including unauthorized responses', async () => {
		vi.mocked(agentApi.status).mockRejectedValueOnce(new Error('Request failed (401)'));
		render(
			<>
				<Toaster />
				<Agent />
			</>,
		);
		expect(await screen.findByText('Request failed (401)')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Ask' })).toBeDisabled();
	});
	it('prevents sending to a local model until it is ready', async () => {
		window.localStorage.setItem('myforever-agent-model-selection', 'local:local-model');
		window.localStorage.setItem('myforever-agent-provider', 'local');
		vi.mocked(agentApi.localStatus).mockResolvedValueOnce({
			engineAvailable: true,
			models: [{ id: 'local-model', name: 'Local model', installed: true }],
			activeModel: '',
			inferenceReady: false,
		});
		const user = userEvent.setup();
		render(
			<>
				<Toaster />
				<Agent />
			</>,
		);
		await screen.findByText(/not loaded yet/);
		await user.type(screen.getByRole('textbox', { name: 'Ask the agent' }), 'Question');
		await user.click(screen.getByRole('button', { name: 'Ask' }));
		const loadButtons = await screen.findAllByRole('button', { name: 'Load model' });
		expect(loadButtons).toHaveLength(2);
		expect(agentApi.localChat).not.toHaveBeenCalled();
		await user.click(loadButtons[0]);
		expect(agentApi.localAction).toHaveBeenCalledWith('models/activate', { model: 'local-model' });
	});
});
