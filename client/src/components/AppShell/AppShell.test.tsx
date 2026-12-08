import { describe, expect, it } from 'vitest';
import { useEffect } from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '../../context/ThemeContext';
import AppShell from './AppShell';

function TitledScreen({ title }: { title: string }): React.JSX.Element {
	useEffect(() => {
		document.title = title;
	}, [title]);
	return <p>screen</p>;
}

function renderAt(path: string) {
	return render(
		<ThemeProvider>
			<MemoryRouter initialEntries={[path]}>
				<Routes>
					<Route element={<AppShell />}>
						<Route path='/admin' element={<TitledScreen title='Health · MyFile' />} />
						<Route path='/dev' element={<p>terminal</p>} />
					</Route>
				</Routes>
			</MemoryRouter>
		</ThemeProvider>,
	);
}

describe('AppShell document title', () => {
	it('leaves the workspace section title alone (regression: every section showed "Files")', () => {
		renderAt('/admin');
		expect(screen.getByText('screen')).toBeInTheDocument();
		expect(document.title).toBe('Health · MyFile');
	});

	it('titles fixed routes itself', () => {
		renderAt('/dev');
		expect(document.title).toBe('Terminal · MyFile');
	});

	it('marks the current area in the primary navigation', () => {
		renderAt('/dev');
		expect(screen.getByRole('link', { name: /terminal/i })).toHaveAttribute('aria-current', 'page');
	});
});
