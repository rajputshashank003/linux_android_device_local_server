import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { operationsApi } from '../../utils/api_request/operations';
import AgenticChat from './AgenticChat';

vi.mock('../../utils/api_request/operations', () => ({
	operationsApi: {
		conversations: vi.fn().mockResolvedValue({ conversations: [] }),
		conversation: vi.fn().mockResolvedValue({ messages: [] }),
		createConversation: vi.fn().mockResolvedValue({ id: 'id1' }),
		renameConversation: vi.fn(),
		deleteConversation: vi.fn(),
		agenticAsk: vi.fn().mockResolvedValue({ model: 'demo' }),
		activity: vi.fn().mockResolvedValue({ events: [], cursor: 0 }),
	},
}));
vi.mock('../../utils/api_request/agent', () => ({
	agentApi: {
		status: vi.fn().mockResolvedValue({ models: [{ id: 'demo', name: 'Demo' }] }),
		localStatus: vi.fn().mockResolvedValue({}),
		files: vi.fn().mockResolvedValue({ items: [] }),
		localAction: vi.fn(),
	},
}));
describe('AgenticChat', () => {
	it('renders the conversation composer and empty state', async () => {
		render(
			<MemoryRouter>
				<AgenticChat />
			</MemoryRouter>,
		);
		expect(await screen.findByRole('heading', { name: 'Agentic Chat' })).toBeInTheDocument();
		expect(screen.getByRole('textbox', { name: 'Message' })).toBeInTheDocument();
		expect(await screen.findByText(/Start a conversation/)).toBeInTheDocument();
	});
	it('creates a conversation, refreshes its messages, then submits the question', async () => {
		const user = userEvent.setup();
		const conversation = vi.mocked(operationsApi.conversation);
		conversation.mockResolvedValueOnce({ messages: [] }).mockResolvedValueOnce({
			messages: [
				{ role: 'user', content: 'hello' },
				{ role: 'assistant', content: 'world' },
			],
		});
		vi.mocked(operationsApi.createConversation).mockResolvedValue({ id: 'id1', title: 'New chat' });
		const ask = vi.mocked(operationsApi.agenticAsk);
		ask.mockResolvedValue({ model: 'demo' });
		render(
			<MemoryRouter>
				<AgenticChat />
			</MemoryRouter>,
		);
		const textbox = await screen.findByRole('textbox', { name: 'Message' });
		await user.type(textbox, 'hello');
		await user.click(screen.getByRole('button', { name: 'Send' }));
		expect(await screen.findByText('world')).toBeInTheDocument();
		expect(ask).toHaveBeenCalledWith(expect.objectContaining({ conversationId: 'id1', question: 'hello' }));
		expect(conversation).toHaveBeenCalledTimes(2);
	});
});
