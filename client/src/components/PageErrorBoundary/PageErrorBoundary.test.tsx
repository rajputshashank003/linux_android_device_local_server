import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import PageErrorBoundary from './PageErrorBoundary';

const Broken = (): React.JSX.Element => {
	throw new Error('chunk 404');
};

describe('PageErrorBoundary', () => {
	it('shows Reload instead of unmounting the app when a page throws', () => {
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		render(
			<>
				<p>header</p>
				<PageErrorBoundary>
					<Broken />
				</PageErrorBoundary>
			</>,
		);
		expect(screen.getByText('header')).toBeInTheDocument();
		expect(screen.getByRole('alert')).toHaveTextContent('This page could not load');
		expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
		vi.restoreAllMocks();
	});

	it('tries the page again when the reset key changes (another page was opened)', () => {
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const { rerender } = render(
			<PageErrorBoundary resetKey='/dev'>
				<Broken />
			</PageErrorBoundary>,
		);
		expect(screen.getByRole('alert')).toBeInTheDocument();
		rerender(
			<PageErrorBoundary resetKey='/home'>
				<p>home page</p>
			</PageErrorBoundary>,
		);
		expect(screen.getByText('home page')).toBeInTheDocument();
		vi.restoreAllMocks();
	});
});
