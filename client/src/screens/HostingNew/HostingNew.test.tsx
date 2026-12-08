import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { DialogProvider } from '../../components/Dialog/DialogContext';
import HostingNew from './HostingNew';

const api = vi.hoisted(() => ({ status: vi.fn(), create: vi.fn(), source: vi.fn() }));
vi.mock('../../utils/api_request/hosting', () => ({ hostingApi: api }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn() }) }));

const ID = 'a'.repeat(32);

const renderNew = () =>
	render(
		<DialogProvider>
			<MemoryRouter initialEntries={['/host/new']}>
				<Routes>
					<Route path='/host/new' element={<HostingNew />} />
					<Route path='/deployed/:id' element={<p>details page</p>} />
				</Routes>
			</MemoryRouter>
		</DialogProvider>,
	);

describe('HostingNew', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		api.status.mockResolvedValue({ available: true, publicPublishingAvailable: true });
		api.create.mockResolvedValue({ id: ID });
		api.source.mockResolvedValue({ id: ID });
	});

	it('renders the header, sub-nav and type cards', async () => {
		renderNew();
		expect(screen.getByRole('heading', { level: 1, name: 'New deployment' })).toBeInTheDocument();
		expect(screen.getByRole('link', { name: /New deployment/ })).toHaveAttribute('aria-current', 'page');
		expect(screen.getByRole('radio', { name: /Container image/ })).toBeChecked();
		await waitFor(() => expect(api.status).toHaveBeenCalled());
	});

	it('sends an inferred name when the name is blank (bug 1)', async () => {
		renderNew();
		await userEvent.type(screen.getByLabelText('Image reference'), 'library/nginx:alpine');
		await userEvent.click(screen.getByRole('button', { name: 'Deploy' }));
		await waitFor(() => expect(api.create).toHaveBeenCalled());
		expect(api.create.mock.calls[0][0]).toMatchObject({ name: 'nginx', image: 'library/nginx:alpine', containerPort: null });
		expect(await screen.findByText('details page')).toBeInTheDocument();
	});

	it('Node.js source: default port 8080 and custom health path (bug 2), keeps values on type switch', async () => {
		renderNew();
		await userEvent.type(screen.getByLabelText('Image reference'), 'nginx');
		await userEvent.click(screen.getByRole('radio', { name: /GitHub Node.js repo/ }));
		await userEvent.type(screen.getByLabelText('GitHub owner'), 'octo');
		await userEvent.type(screen.getByLabelText('Repository'), 'hello');
		await userEvent.clear(screen.getByLabelText('Port'));
		const health = screen.getByLabelText('Health-check path');
		await userEvent.clear(health);
		await userEvent.type(health, '/ready');
		await userEvent.click(screen.getByRole('radio', { name: /Container image/ }));
		expect(screen.getByLabelText('Image reference')).toHaveValue('nginx');
		await userEvent.click(screen.getByRole('radio', { name: /GitHub Node.js repo/ }));
		expect(screen.getByLabelText('GitHub owner')).toHaveValue('octo');
		await userEvent.click(screen.getByRole('button', { name: 'Deploy' }));
		await waitFor(() => expect(api.source).toHaveBeenCalled());
		expect(api.source.mock.calls[0][0]).toMatchObject({
			name: 'hello',
			owner: 'octo',
			repository: 'hello',
			containerPort: 8080,
			healthPath: '/ready',
		});
	});

	it('shows inline validation and does not submit invalid input', async () => {
		renderNew();
		await userEvent.type(screen.getByLabelText('Command override (optional)'), 'node server.js');
		await userEvent.click(screen.getByRole('button', { name: 'Deploy' }));
		expect(await screen.findByText(/Enter an image reference/)).toBeInTheDocument();
		expect(screen.getByText(/not valid JSON/)).toBeInTheDocument();
		expect(api.create).not.toHaveBeenCalled();
	});

	it('serializes env rows to the environment object', async () => {
		renderNew();
		await userEvent.type(screen.getByLabelText('Image reference'), 'nginx');
		await userEvent.type(screen.getByLabelText('Variable 1 name'), 'API_URL');
		await userEvent.type(screen.getByLabelText('Variable 1 value'), 'http://x');
		await userEvent.click(screen.getByRole('button', { name: 'Add variable' }));
		await userEvent.type(screen.getByLabelText('Variable 2 name'), 'MODE');
		await userEvent.type(screen.getByLabelText('Variable 2 value'), 'prod');
		await userEvent.click(screen.getByRole('button', { name: 'Deploy' }));
		await waitFor(() => expect(api.create).toHaveBeenCalled());
		expect(api.create.mock.calls[0][0].environment).toEqual({ API_URL: 'http://x', MODE: 'prod' });
	});

	it('requires confirmation before deploying publicly (bug 7)', async () => {
		renderNew();
		await userEvent.type(screen.getByLabelText('Image reference'), 'nginx');
		await userEvent.click(screen.getByRole('radio', { name: /Public/ }));
		await userEvent.click(screen.getByRole('button', { name: 'Deploy' }));
		await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
		expect(api.create).not.toHaveBeenCalled();
		await userEvent.click(screen.getByRole('button', { name: 'Deploy' }));
		await userEvent.click(await screen.findByRole('button', { name: 'Deploy publicly' }));
		await waitFor(() => expect(api.create).toHaveBeenCalled());
		expect(api.create.mock.calls[0][0].public).toBe(true);
	});

	it('disables public visibility when publishing is not configured', async () => {
		api.status.mockResolvedValue({ publicPublishingAvailable: false, publicPublishingMessage: 'No public origin.' });
		renderNew();
		expect(await screen.findByText('No public origin.')).toBeInTheDocument();
		expect(screen.getByRole('radio', { name: /Public/ })).toBeDisabled();
	});

	it('shows the server error and keeps form values', async () => {
		api.create.mockRejectedValue(new Error('Application name is required.'));
		renderNew();
		await userEvent.type(screen.getByLabelText('Image reference'), 'nginx');
		await userEvent.click(screen.getByRole('button', { name: 'Deploy' }));
		expect(await screen.findByText('Application name is required.')).toBeInTheDocument();
		expect(screen.getByLabelText('Image reference')).toHaveValue('nginx');
		expect(screen.getByRole('button', { name: 'Deploy' })).toBeEnabled();
	});
});
