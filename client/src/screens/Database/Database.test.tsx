import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Database from './Database';

const api = vi.hoisted(() => ({ overview: vi.fn(), table: vi.fn() }));
vi.mock('../../utils/api_request/database', () => ({ databaseApi: api }));

const table = (overrides = {}) => ({
	table: 'settings',
	columns: [
		{ name: 'id', type: 'INTEGER', primaryKey: true },
		{ name: 'value', type: 'TEXT' },
	],
	records: [{ id: 1, value: { theme: 'dark' } }],
	total: 1,
	page: 1,
	limit: 25,
	pages: 1,
	sort: 'id',
	direction: 'ASC',
	...overrides,
});

describe('Database', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		api.overview.mockResolvedValue({ type: 'SQLite', state: 'ready', tables: [{ name: 'settings', recordCount: 1 }] });
		api.table.mockResolvedValue(table());
	});

	it('renders object cells as JSON, not [object Object] (regression)', async () => {
		render(<Database />);
		expect(await screen.findByText('{"theme":"dark"}')).toBeInTheDocument();
		expect(screen.queryByText('[object Object]')).not.toBeInTheDocument();
	});

	it('sorts by a column and loads the overview only once', async () => {
		render(<Database />);
		await screen.findByText('{"theme":"dark"}');
		await userEvent.click(screen.getByRole('button', { name: /^value$/ }));
		await waitFor(() => expect(api.table).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'value', direction: 'asc' })));
		await userEvent.click(screen.getByRole('button', { name: /^value$/ }));
		await waitFor(() => expect(api.table).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'value', direction: 'desc' })));
		expect(api.overview).toHaveBeenCalledTimes(1);
	});

	it('opens a record detail dialog', async () => {
		render(<Database />);
		await userEvent.click(await screen.findByText('{"theme":"dark"}'));
		const dialog = screen.getByRole('dialog', { name: 'settings record' });
		expect(within(dialog).getByText(/"theme": "dark"/)).toBeInTheDocument();
	});

	it('shows an empty-search message', async () => {
		api.table.mockResolvedValue(table({ records: [], total: 0 }));
		render(<Database />);
		await userEvent.type(await screen.findByLabelText('Search records'), 'zzz');
		expect(await screen.findByText('No matching records')).toBeInTheDocument();
	});
});
