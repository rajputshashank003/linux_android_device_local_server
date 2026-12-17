import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '../../context/ThemeContext';
import GlobalMenu, { legacySwitchHref } from './GlobalMenu';

const renderMenu = () =>
	render(
		<ThemeProvider>
			<MemoryRouter initialEntries={['/host/new']}>
				<GlobalMenu />
				<button type='button'>After</button>
			</MemoryRouter>
		</ThemeProvider>,
	);

describe('GlobalMenu', () => {
	it('links the classic interface to the current page', async () => {
		renderMenu();
		await userEvent.click(screen.getByRole('button', { name: 'Open menu' }));
		expect(screen.getByRole('menuitem', { name: /Classic interface/ })).toHaveAttribute('href', legacySwitchHref('/host/new'));
	});

	it('slides the selection highlight to the chosen option', async () => {
		renderMenu();
		await userEvent.click(screen.getByRole('button', { name: 'Open menu' }));
		const themes = screen.getByRole('radiogroup', { name: 'Theme' });
		await userEvent.click(screen.getByRole('radio', { name: 'Dark' }));
		expect(themes.style.getPropertyValue('--segment-index')).toBe('1');
		await userEvent.click(screen.getByRole('radio', { name: 'Light' }));
		expect(themes.style.getPropertyValue('--segment-index')).toBe('0');
		expect(themes.style.getPropertyValue('--segment-on')).toBe('1');
	});

	it('closes on Escape and returns focus to the trigger', async () => {
		renderMenu();
		const trigger = screen.getByRole('button', { name: 'Open menu' });
		await userEvent.click(trigger);
		await userEvent.keyboard('{Escape}');
		expect(screen.queryByRole('menu')).not.toBeInTheDocument();
		expect(trigger).toHaveFocus();
	});

	it('closes when focus moves outside the menu', async () => {
		renderMenu();
		await userEvent.click(screen.getByRole('button', { name: 'Open menu' }));
		screen.getByRole('menuitem', { name: /Source on GitHub/ }).focus();
		await userEvent.tab();
		expect(screen.getByRole('button', { name: 'After' })).toHaveFocus();
		expect(screen.queryByRole('menu')).not.toBeInTheDocument();
	});
});
