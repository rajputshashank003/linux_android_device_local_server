import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DialogProvider } from '../../components/Dialog/DialogContext';
import DirectHosting from './DirectHosting';

const api = vi.hoisted(() => ({
	status: vi.fn(),
	logs: vi.fn(),
	diagnose: vi.fn(),
	configure: vi.fn(),
	start: vi.fn(),
	restart: vi.fn(),
	stop: vi.fn(),
	dnsUpdate: vi.fn(),
	dnsStart: vi.fn(),
	dnsStop: vi.fn(),
}));
vi.mock('../../utils/api_request/operations', () => ({ directHostingApi: api }));

const renderPanel = () =>
	render(
		<DialogProvider>
			<DirectHosting />
		</DialogProvider>,
	);

describe('DirectHosting', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		api.status.mockResolvedValue({ configuredHostname: 'direct.example.com', directProxyRunning: true, caddyInstalled: true });
	});

	it('restart requires the typed hostname and sends confirmHostname (regression: empty body stopped Caddy)', async () => {
		api.restart.mockResolvedValue({ message: 'Restarted' });
		renderPanel();
		await userEvent.click(await screen.findByRole('button', { name: 'Restart' }));
		const confirm = screen.getByRole('button', { name: 'Restart proxy' });
		expect(confirm).toBeDisabled();
		await userEvent.type(screen.getByRole('textbox'), 'direct.example.com');
		await userEvent.click(confirm);
		await waitFor(() => expect(api.restart).toHaveBeenCalledWith('direct.example.com'));
	});

	it('cancelling the restart dialog sends nothing', async () => {
		renderPanel();
		await userEvent.click(await screen.findByRole('button', { name: 'Restart' }));
		await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
		expect(api.restart).not.toHaveBeenCalled();
	});

	it('keeps diagnostics output visible instead of overwriting it with status', async () => {
		api.diagnose.mockResolvedValue({ classification: 'Inbound blocked by CGNAT', configuredHostname: 'direct.example.com' });
		renderPanel();
		await userEvent.click(await screen.findByRole('button', { name: 'Run diagnostics' }));
		expect((await screen.findAllByText('Inbound blocked by CGNAT')).length).toBeGreaterThan(0);
	});

	it('shows a retryable error when status fails', async () => {
		api.status.mockRejectedValueOnce(new Error('boom')).mockResolvedValue({});
		renderPanel();
		expect(await screen.findByRole('alert')).toHaveTextContent('boom');
		await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
		await waitFor(() => expect(api.status).toHaveBeenCalledTimes(2));
	});
});
