import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REPOSITORY_URL } from '../../constants';
import { THEME_STORAGE_KEY, ThemeProvider } from '../../context/ThemeContext';
import Landing from './Landing';
import { FEATURES, INSTALL_COMMAND, PRINCIPLES } from './helpers';

function renderLanding() {
	return render(
		<ThemeProvider>
			<Landing />
		</ThemeProvider>,
	);
}

describe('Landing', () => {
	beforeEach(() => {
		window.localStorage.removeItem(THEME_STORAGE_KEY);
		document.documentElement.dataset.theme = 'light';
	});
	afterEach(() => vi.restoreAllMocks());

	it('shows the public headline, workspace entry points and no hosting copy', () => {
		renderLanding();
		expect(screen.getByRole('heading', { level: 1, name: /your files, in your hands/i })).toBeInTheDocument();
		for (const link of screen.getAllByRole('link', { name: /open workspace/i })) {
			expect(link).toHaveAttribute('href', '/admin');
		}
		expect(screen.getByRole('link', { name: 'Admin Login' })).toHaveAttribute('href', '/admin');
		expect(screen.queryByText(/hosting/i)).not.toBeInTheDocument();
	});

	it('renders all nine legacy features', () => {
		renderLanding();
		expect(FEATURES).toHaveLength(9);
		const section = document.getElementById('features') as HTMLElement;
		for (const feature of FEATURES) {
			expect(within(section).getByRole('heading', { level: 3, name: feature.title })).toBeInTheDocument();
			expect(within(section).getByText(feature.body)).toBeInTheDocument();
		}
		expect(within(section).getAllByRole('heading', { level: 3 })).toHaveLength(9);
	});

	it('renders the three about principles and the GitHub section', () => {
		renderLanding();
		const about = document.getElementById('about') as HTMLElement;
		for (const principle of PRINCIPLES) {
			expect(within(about).getByRole('heading', { name: principle.title })).toBeInTheDocument();
		}
		const github = document.getElementById('github') as HTMLElement;
		expect(within(github).getByRole('heading', { name: /explore myfile on github/i })).toBeInTheDocument();
		expect(within(github).getByRole('link', { name: /view repository/i })).toHaveAttribute('href', REPOSITORY_URL);
	});

	it('links header and footer navigation to in-page anchors that exist', () => {
		renderLanding();
		const nav = screen.getByRole('navigation', { name: /page sections/i });
		const anchors = within(nav).getAllByRole('link');
		expect(anchors.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
			['Home', '#home'],
			['Features', '#features'],
			['About', '#about'],
			['GitHub', '#github'],
		]);
		for (const anchor of anchors) {
			expect(document.getElementById(anchor.getAttribute('href')!.slice(1))).not.toBeNull();
		}
		const footer = screen.getByRole('navigation', { name: /footer/i });
		expect(within(footer).getByRole('link', { name: 'About' })).toHaveAttribute('href', '#about');
		expect(within(footer).getByRole('link', { name: 'Features' })).toHaveAttribute('href', '#features');
		expect(within(footer).getByRole('link', { name: 'GitHub' })).toHaveAttribute('href', REPOSITORY_URL);
		expect(within(footer).getByRole('link', { name: 'Admin Login' })).toHaveAttribute('href', '/admin');
	});

	it('opens every external link in a new tab with rel=noopener', () => {
		renderLanding();
		const external = screen.getAllByRole('link').filter((a) => /^https?:/.test(a.getAttribute('href') ?? ''));
		expect(external.length).toBeGreaterThanOrEqual(4);
		for (const link of external) {
			expect(link).toHaveAttribute('href', REPOSITORY_URL);
			expect(link).toHaveAttribute('target', '_blank');
			expect(link.getAttribute('rel')).toMatch(/\bnoopener\b/);
			expect(link.getAttribute('rel')).toMatch(/\bnoreferrer\b/);
		}
	});

	it('toggles the theme and persists the explicit choice', async () => {
		const user = userEvent.setup();
		renderLanding();
		await user.click(screen.getByRole('button', { name: /switch to dark theme/i }));
		expect(document.documentElement.dataset.theme).toBe('dark');
		expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
		await user.click(screen.getByRole('button', { name: /switch to light theme/i }));
		expect(document.documentElement.dataset.theme).toBe('light');
	});

	it('shows the real install command and copies it to the clipboard', async () => {
		const user = userEvent.setup();
		renderLanding();
		expect(screen.getByLabelText('Install command')).toHaveTextContent(INSTALL_COMMAND);
		expect(INSTALL_COMMAND).toContain('bash run_myforever.sh');
		await user.click(screen.getByRole('button', { name: /copy install command/i }));
		expect(await navigator.clipboard.readText()).toBe(INSTALL_COMMAND);
		expect(screen.getByRole('status')).toHaveTextContent('Copied');
	});

	it('reports a failed copy instead of throwing', async () => {
		const user = userEvent.setup();
		vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
		renderLanding();
		await user.click(screen.getByRole('button', { name: /copy install command/i }));
		expect(await screen.findByRole('status')).toHaveTextContent('Copy failed');
	});
});
