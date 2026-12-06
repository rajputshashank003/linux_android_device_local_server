import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '../../context/ThemeContext';
import Landing from './Landing';
describe('Landing', () => {
	it('shows the public message, admin entry and no hosting copy', () => {
		render(
			<MemoryRouter>
				<ThemeProvider>
					<Landing />
				</ThemeProvider>
			</MemoryRouter>,
		);
		expect(screen.getByRole('heading', { name: /your files, in your hands/i })).toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'Admin Login' })).toHaveAttribute('href', '/admin');
		expect(screen.queryByText(/hosting/i)).not.toBeInTheDocument();
	});
	it('toggles the theme preference', () => {
		render(
			<MemoryRouter>
				<ThemeProvider>
					<Landing />
				</ThemeProvider>
			</MemoryRouter>,
		);
		fireEvent.click(screen.getByRole('button', { name: /toggle theme/i }));
		expect(document.documentElement.dataset.theme).toBe('dark');
	});
});
