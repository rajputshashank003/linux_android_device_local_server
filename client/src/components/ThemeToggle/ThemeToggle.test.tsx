import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../../context/ThemeContext';
import ThemeToggle from './ThemeToggle';

const renderToggle = () =>
	render(
		<ThemeProvider>
			<ThemeToggle />
		</ThemeProvider>,
	);

describe('ThemeToggle', () => {
	beforeEach(() => {
		window.localStorage.clear();
		window.localStorage.setItem('myforever-theme', 'light');
	});
	afterEach(() => {
		delete (document as { startViewTransition?: unknown }).startViewTransition;
		delete document.documentElement.dataset.lite;
		vi.restoreAllMocks();
	});

	it('switches at once without View Transitions', async () => {
		renderToggle();
		await userEvent.click(screen.getByRole('button', { name: 'Switch to dark theme' }));
		expect(document.documentElement.dataset.theme).toBe('dark');
		expect(screen.getByRole('button', { name: 'Switch to light theme' })).toHaveAttribute('data-dark', 'true');
	});

	it('uses a View Transition when available, with the reveal centred on the button', async () => {
		const start = vi.fn((update: () => void) => {
			update();
			return { ready: Promise.resolve() };
		});
		(document as { startViewTransition?: unknown }).startViewTransition = start;
		renderToggle();
		await userEvent.click(screen.getByRole('button', { name: 'Switch to dark theme' }));
		expect(start).toHaveBeenCalledTimes(1);
		expect(document.documentElement.dataset.theme).toBe('dark');
		expect(document.documentElement.style.getPropertyValue('--reveal-r')).toMatch(/px$/);
	});

	it('skips the animation in lite mode', async () => {
		const start = vi.fn();
		(document as { startViewTransition?: unknown }).startViewTransition = start;
		document.documentElement.dataset.lite = 'true';
		renderToggle();
		await userEvent.click(screen.getByRole('button', { name: 'Switch to dark theme' }));
		expect(start).not.toHaveBeenCalled();
		expect(document.documentElement.dataset.theme).toBe('dark');
	});
});
