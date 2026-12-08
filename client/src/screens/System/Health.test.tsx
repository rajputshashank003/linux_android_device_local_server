import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Health from './Health';

const api = vi.hoisted(() => ({ snapshot: vi.fn(), live: vi.fn(), ready: vi.fn(), memory: vi.fn() }));
vi.mock('../../utils/api_request/health', () => ({ healthApi: api }));

describe('Health', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		api.live.mockResolvedValue({ state: 'alive' });
		api.ready.mockResolvedValue({ state: 'ready' });
	});

	it('renders a real panel (not a JSON dump) with overall status and tiles', async () => {
		api.snapshot.mockResolvedValue({
			overall: 'healthy',
			application: { state: 'healthy', uptimeSeconds: 3725 },
			resources: { cpuPercent: 12.5, memoryTotalBytes: 1000, memoryUsedBytes: 500, storage: { usedPercent: 40 } },
		});
		render(<Health />);
		expect(await screen.findByLabelText('Overall status healthy')).toBeInTheDocument();
		expect(screen.getAllByRole('article').length).toBeGreaterThan(0);
		expect(screen.getByText('No recent errors in the retained log window.')).toBeInTheDocument();
	});

	it('probes OpenRouter on request', async () => {
		api.snapshot.mockResolvedValue({ overall: 'healthy', openrouter: { state: 'configured' } });
		render(<Health />);
		await userEvent.click(await screen.findByRole('button', { name: /check openrouter/i }));
		await waitFor(() => expect(api.snapshot).toHaveBeenCalledWith(true));
	});

	it('shows an error with retry when the snapshot fails', async () => {
		api.snapshot.mockRejectedValue(new Error('offline'));
		render(<Health />);
		expect(await screen.findByRole('alert')).toHaveTextContent('offline');
	});
});
