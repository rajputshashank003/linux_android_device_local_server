import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import HostingOverview from './HostingOverview';

const api = vi.hoisted(() => ({ status: vi.fn(), list: vi.fn() }));
vi.mock('../../utils/api_request/hosting', () => ({ hostingApi: api }));

const renderOverview = () =>
	render(
		<MemoryRouter initialEntries={['/host']}>
			<HostingOverview />
		</MemoryRouter>,
	);

describe('HostingOverview', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		api.list.mockResolvedValue({
			apps: [
				{ id: 'a'.repeat(32), name: 'Blog', status: 'running', running: true, image_reference: 'ghost:5', created_at: 2 },
				{ id: 'b'.repeat(32), name: 'Queue', status: 'pulling', image_reference: 'redis', created_at: 1 },
				{ id: 'c'.repeat(32), name: 'Old', status: 'stopped', image_reference: 'nginx', created_at: 0 },
			],
		});
		api.status.mockResolvedValue({
			available: true,
			runtime: { name: 'PRoot-Distro OCI', architecture: 'aarch64' },
			nodeSource: { available: true, version: 'v22.1.0', architecture: 'arm64' },
			resources: { memoryAvailableBytes: 2147483648, memoryTotalBytes: 8589934592, activeDeployments: 1, warnings: ['Low storage'] },
			storageFreeBytes: 1073741824,
			publicPublishingAvailable: false,
		});
	});

	it('shows KPI tiles with transitioning apps separate from stopped (bug 6)', async () => {
		renderOverview();
		expect(screen.getByRole('heading', { level: 1, name: 'Hosting' })).toBeInTheDocument();
		expect(await screen.findByLabelText('Running: 1')).toBeInTheDocument();
		expect(screen.getByLabelText('Transitioning: 1')).toBeInTheDocument();
		expect(screen.getByLabelText('Stopped: 1')).toBeInTheDocument();
		expect(screen.getByLabelText('Failed: 0')).toBeInTheDocument();
	});

	it('renders runtime status as readable rows, not raw JSON (bug 6)', async () => {
		renderOverview();
		const card = (await screen.findByRole('heading', { name: 'Runtime & resources' })).closest('section') as HTMLElement;
		expect(await within(card).findByText('PRoot-Distro OCI')).toBeInTheDocument();
		expect(within(card).getByText('v22.1.0 (arm64)')).toBeInTheDocument();
		expect(within(card).getByText('Low storage')).toBeInTheDocument();
		expect(card.textContent).not.toMatch(/[{}"]/);
	});

	it('lists recent deployments newest first and links action cards', async () => {
		renderOverview();
		const links = await screen.findAllByRole('link', { name: /ghost:5|redis|nginx/ });
		expect(links[0]).toHaveAttribute('href', `/deployed/${'a'.repeat(32)}`);
		expect(screen.getByRole('link', { name: /Deploy a new app/ })).toHaveAttribute('href', '/host/new');
		expect(screen.getByRole('link', { name: /Manage deployments/ })).toHaveAttribute('href', '/host/existing');
		expect(screen.getByRole('link', { name: /Overview/ })).toHaveAttribute('aria-current', 'page');
	});

	it('shows an error with retry', async () => {
		api.list.mockRejectedValueOnce(new Error('Applications could not be listed'));
		renderOverview();
		expect(await screen.findByText('Applications could not be listed')).toBeInTheDocument();
		await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
		expect(await screen.findByLabelText('Running: 1')).toBeInTheDocument();
	});

	it('shows an empty state without deployments', async () => {
		api.list.mockResolvedValue({ apps: [] });
		renderOverview();
		expect(await screen.findByText('No deployments yet')).toBeInTheDocument();
	});
});
