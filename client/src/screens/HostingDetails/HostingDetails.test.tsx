import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { DialogProvider } from '../../components/Dialog/DialogContext';
import HostingDetails from './HostingDetails';

const api = vi.hoisted(() => ({ detail: vi.fn(), logs: vi.fn(), action: vi.fn() }));
vi.mock('../../utils/api_request/hosting', () => ({ hostingApi: api }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), loading: vi.fn(() => 't') }));
vi.mock('react-hot-toast', () => ({ default: toast }));

const ID = 'd'.repeat(32);
const APP = {
	id: ID,
	name: 'Blog',
	status: 'running',
	running: true,
	image_reference: 'ghost:5',
	container_port: 2368,
	host_port: 2368,
	health_path: '/health',
	route: `/hosted/${ID}/`,
	public: false,
	imageConfiguration: { exposedPorts: ['2368/tcp'], dockerHealthcheckConfigured: true, volumeDeclarations: 2 },
	unsupportedRequirements: ['Docker networking is unavailable.'],
};
const notFound = () => Object.assign(new Error('Application not found'), { status: 404 });

const renderDetails = (id = ID) =>
	render(
		<DialogProvider>
			<MemoryRouter initialEntries={[`/deployed/${id}`]}>
				<Routes>
					<Route path='/deployed/:id' element={<HostingDetails />} />
					<Route path='/host/existing' element={<p>deployments list</p>} />
				</Routes>
			</MemoryRouter>
		</DialogProvider>,
	);

describe('HostingDetails', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		api.detail.mockResolvedValue(APP);
		api.logs.mockResolvedValue({ appId: ID, logs: 'line one\nline two' });
		api.action.mockResolvedValue({});
	});
	afterEach(() => vi.useRealTimers());

	it('renders the header, overview definition list and private route', async () => {
		renderDetails();
		expect(await screen.findByRole('heading', { level: 1, name: 'Blog' })).toBeInTheDocument();
		expect(screen.getByText('Deployment ID')).toBeInTheDocument();
		expect(screen.getByText(`/hosted/${ID}/`)).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Stop' })).toBeEnabled();
		expect(screen.getByRole('button', { name: 'Restart' })).toBeEnabled();
		expect(screen.getByRole('link', { name: /Deployments/ })).toHaveAttribute('aria-current', 'page');
	});

	it('navigates to the list after delete instead of erroring on the 404 refresh (bug 3)', async () => {
		api.detail.mockResolvedValueOnce(APP).mockRejectedValue(notFound());
		renderDetails();
		await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
		await userEvent.click(await screen.findByRole('button', { name: 'Delete deployment' }));
		expect(await screen.findByText('deployments list')).toBeInTheDocument();
		expect(api.action).toHaveBeenCalledWith(ID, 'delete', { confirm: ID });
		expect(toast.success).toHaveBeenCalledWith('Blog deleted.', { id: 't' });
	});

	it('shows a not-found empty state for a 404', async () => {
		api.detail.mockRejectedValue(notFound());
		renderDetails();
		expect(await screen.findByText('Deployment not found')).toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'Back to deployments' })).toHaveAttribute('href', '/host/existing');
	});

	it('rejects an invalid ID without a request', () => {
		renderDetails('not-an-id');
		expect(screen.getByText('This deployment ID is invalid.')).toBeInTheDocument();
		expect(api.detail).not.toHaveBeenCalled();
	});

	it('renders log text in a mono viewer, not JSON (bug 4)', async () => {
		renderDetails();
		await userEvent.click(await screen.findByRole('tab', { name: 'Logs' }));
		const viewer = await screen.findByLabelText('Application log output');
		expect(viewer.textContent).toBe('line one\nline two');
		expect(viewer.textContent).not.toContain('\\n');
		api.logs.mockResolvedValue({ logs: 'line three' });
		await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
		await waitFor(() => expect(viewer.textContent).toBe('line three'));
	});

	it('shows diagnostics: healthcheck, volumes and unsupported features', async () => {
		renderDetails();
		await userEvent.click(await screen.findByRole('tab', { name: 'Diagnostics' }));
		expect(screen.getByText(/does not run it/)).toBeInTheDocument();
		expect(screen.getByText(/2 VOLUME paths/)).toBeInTheDocument();
		expect(screen.getByText('Docker networking is unavailable.')).toBeInTheDocument();
	});

	it('polls while the deployment is transitioning (bug 6)', async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		api.detail
			.mockResolvedValueOnce({ ...APP, status: 'pulling', running: false, job: { status: 'running', progress: 'queued' } })
			.mockResolvedValue(APP);
		renderDetails();
		expect(await screen.findByText('Pulling')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled();
		await act(async () => {
			await vi.advanceTimersByTimeAsync(2600);
		});
		await waitFor(() => expect(api.detail).toHaveBeenCalledTimes(2));
		expect(await screen.findByRole('button', { name: 'Stop' })).toBeEnabled();
	});

	it('asks before publishing publicly (bug 7)', async () => {
		renderDetails();
		await userEvent.click(await screen.findByRole('button', { name: 'Publish publicly' }));
		await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
		expect(api.action).not.toHaveBeenCalled();
		await userEvent.click(screen.getByRole('button', { name: 'Publish publicly' }));
		await userEvent.click(await screen.findByRole('button', { name: 'Publish' }));
		await waitFor(() => expect(api.action).toHaveBeenCalledWith(ID, 'publish', { public: true }));
	});
});
