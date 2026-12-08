import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Logs from './Logs';

const api = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock('../../utils/api_request/logs', () => ({ logsApi: api }));

describe('Logs', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		api.list.mockResolvedValue({
			events: [
				{ time: '2026-12-08T10:00:00Z', event: 'request', details: { http_status: 200, path: '/api/list' } },
				{ time: '2026-12-08T10:00:01Z', event: 'request', details: { http_status: 500, path: '/api/boom' } },
			],
			components: [{ source: 'agent', lines: [{ line: 'WARNING model slow' }] }],
		});
	});

	it('requests 500 lines like the legacy page and renders rows', async () => {
		render(<Logs />);
		expect(await screen.findByText(/\/api\/boom/)).toBeInTheDocument();
		expect(api.list).toHaveBeenCalledWith(500);
		expect(screen.getByText(/model slow/)).toBeInTheDocument();
	});

	it('filters by text search', async () => {
		render(<Logs />);
		await screen.findByText(/\/api\/boom/);
		await userEvent.type(screen.getByRole('searchbox'), 'model');
		await waitFor(() => expect(screen.queryByText(/\/api\/boom/)).not.toBeInTheDocument());
		expect(screen.getByText(/model slow/)).toBeInTheDocument();
	});

	it('shows an error state', async () => {
		api.list.mockRejectedValue(new Error('nope'));
		render(<Logs />);
		expect(await screen.findByRole('alert')).toHaveTextContent('nope');
	});
});
