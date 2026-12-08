import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { DialogProvider } from '../../components/Dialog/DialogContext';
import HostingExisting from './HostingExisting';

const api = vi.hoisted(() => ({ status: vi.fn(), list: vi.fn(), action: vi.fn() }));
vi.mock('../../utils/api_request/hosting', () => ({ hostingApi: api }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), loading: vi.fn(() => 't') }));
vi.mock('react-hot-toast', () => ({ default: toast }));

const RUNNING = { id: 'a'.repeat(32), name: 'Blog', status: 'running', running: true, image_reference: 'ghost:5', container_port: 2368 };
const STOPPED = {
	id: 'b'.repeat(32),
	name: 'Shop',
	status: 'stopped',
	running: false,
	deploymentType: 'node-source',
	source: { owner: 'acme', repository: 'shop', branch: 'main' },
};
const PULLING = { id: 'c'.repeat(32), name: 'Cache', status: 'pulling', image_reference: 'redis' };

const renderList = () =>
	render(
		<DialogProvider>
			<MemoryRouter initialEntries={['/host/existing']}>
				<HostingExisting />
			</MemoryRouter>
		</DialogProvider>,
	);

const card = async (name: string) => (await screen.findByRole('link', { name })).closest('li') as HTMLElement;

describe('HostingExisting', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		api.list.mockResolvedValue({ apps: [RUNNING, STOPPED, PULLING] });
		api.status.mockResolvedValue({ available: true });
		api.action.mockResolvedValue({});
	});

	it('shows state-aware actions per deployment (bug 5)', async () => {
		renderList();
		const running = await card('Blog');
		expect(within(running).getByRole('button', { name: 'Stop' })).toBeEnabled();
		expect(within(running).queryByRole('button', { name: 'Start' })).not.toBeInTheDocument();
		const stopped = await card('Shop');
		expect(within(stopped).getByRole('button', { name: 'Start' })).toBeEnabled();
		expect(within(stopped).getByText('acme/shop@main')).toBeInTheDocument();
		const pulling = await card('Cache');
		expect(within(pulling).queryByRole('button', { name: /^(Start|Stop)$/ })).not.toBeInTheDocument();
	});

	it('runs an action, shows busy state, then refreshes', async () => {
		let resolve: (value: unknown) => void = () => undefined;
		api.action.mockReturnValue(new Promise((r) => (resolve = r)));
		renderList();
		const running = await card('Blog');
		await userEvent.click(within(running).getByRole('button', { name: 'Stop' }));
		expect(within(running).getByRole('status')).toHaveTextContent('Stop');
		expect(within(running).getByRole('button', { name: 'Stop' })).toBeDisabled();
		expect(api.action).toHaveBeenCalledWith(RUNNING.id, 'stop', undefined);
		resolve({});
		await waitFor(() => expect(api.list).toHaveBeenCalledTimes(2));
	});

	it('reports a failed action instead of an unhandled rejection (bug 5)', async () => {
		api.action.mockRejectedValue(new Error('Runtime unavailable'));
		renderList();
		const stopped = await card('Shop');
		await userEvent.click(within(stopped).getByRole('button', { name: 'Start' }));
		await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Runtime unavailable', { id: 't' }));
		expect(within(stopped).getByRole('button', { name: 'Start' })).toBeEnabled();
	});

	it('confirms delete through the dialog, not window.confirm (bug 7)', async () => {
		const native = vi.spyOn(window, 'confirm');
		renderList();
		const stopped = await card('Shop');
		await userEvent.click(within(stopped).getByRole('button', { name: 'More actions for Shop' }));
		await userEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
		await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
		expect(api.action).not.toHaveBeenCalled();
		await userEvent.click(within(stopped).getByRole('button', { name: 'More actions for Shop' }));
		await userEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
		await userEvent.click(await screen.findByRole('button', { name: 'Delete deployment' }));
		await waitFor(() => expect(api.action).toHaveBeenCalledWith(STOPPED.id, 'delete', { confirm: STOPPED.id }));
		expect(native).not.toHaveBeenCalled();
	});

	it('filters by status pill and search', async () => {
		renderList();
		await card('Blog');
		await userEvent.click(screen.getByRole('button', { name: /Transitioning/ }));
		expect(screen.queryByRole('link', { name: 'Blog' })).not.toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'Cache' })).toBeInTheDocument();
		await userEvent.click(screen.getByRole('button', { name: /^All/ }));
		await userEvent.type(screen.getByRole('searchbox', { name: 'Search deployments' }), 'shop');
		expect(screen.getByRole('link', { name: 'Shop' })).toBeInTheDocument();
		expect(screen.queryByRole('link', { name: 'Blog' })).not.toBeInTheDocument();
		await userEvent.type(screen.getByRole('searchbox'), 'zzz');
		expect(screen.getByText('No matching deployments')).toBeInTheDocument();
	});

	it('shows an empty state', async () => {
		api.list.mockResolvedValue({ apps: [] });
		renderList();
		expect(await screen.findByText('No deployments yet')).toBeInTheDocument();
	});
});
