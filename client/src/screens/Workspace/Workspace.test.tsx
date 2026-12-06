import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import Workspace from './Workspace';
vi.mock('./useWorkspace', () => ({
	default: () => ({
		section: 'files',
		path: '',
		setPath: vi.fn(),
		items: [],
		loading: false,
		error: '',
		refresh: vi.fn(),
		search: '',
		setSearch: vi.fn(),
		status: '',
		action: vi.fn(),
		clipboard: '',
		setClipboard: vi.fn(),
		dirty: false,
		setDirty: vi.fn(),
		response: null,
		setResponse: vi.fn(),
	}),
}));
describe('Workspace', () => {
	it('shows the files empty state and accessible controls', () => {
		render(
			<MemoryRouter>
				<Workspace />
			</MemoryRouter>,
		);
		expect(screen.getByRole('heading', { name: 'Your files' })).toBeInTheDocument();
		expect(screen.getByText('This folder is empty.')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'New folder' })).toBeInTheDocument();
	});
});
