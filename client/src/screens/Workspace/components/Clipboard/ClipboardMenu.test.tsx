import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ClipboardMenu from './ClipboardMenu';

function renderMenu(run = vi.fn(), move = vi.fn()) {
	render(
		<ClipboardMenu
			label='Actions for note'
			triggerLabel='More actions for note'
			trigger='⋯'
			entries={[
				{ key: 'copy', label: 'Copy', run },
				{ key: 'move', label: 'Move to…', submenu: [{ key: 'work', label: 'Work', checked: false, run: move }] },
			]}
		/>,
	);
	return { run, move, trigger: screen.getByRole('button', { name: 'More actions for note' }) };
}

describe('ClipboardMenu', () => {
	it('is keyboard operable and returns focus to the trigger on Escape', async () => {
		const user = userEvent.setup();
		const { trigger } = renderMenu();
		await user.click(trigger);
		expect(trigger).toHaveAttribute('aria-expanded', 'true');
		expect(screen.getByRole('menuitem', { name: 'Copy' })).toHaveFocus();
		await user.keyboard('{ArrowDown}');
		expect(screen.getByRole('menuitem', { name: 'Move to…' })).toHaveFocus();
		await user.keyboard('{ArrowDown}');
		expect(screen.getByRole('menuitem', { name: 'Copy' })).toHaveFocus();
		await user.keyboard('{Escape}');
		expect(screen.queryByRole('menu')).not.toBeInTheDocument();
		expect(trigger).toHaveFocus();
	});

	it('opens a submenu with a back item and runs the chosen entry', async () => {
		const user = userEvent.setup();
		const { move, trigger } = renderMenu();
		await user.click(trigger);
		await user.click(screen.getByRole('menuitem', { name: 'Move to…' }));
		expect(screen.getByRole('menu', { name: 'Move to…' })).toBeInTheDocument();
		await user.keyboard('{Escape}');
		expect(screen.getByRole('menuitem', { name: 'Copy' })).toBeInTheDocument();
		await user.click(screen.getByRole('menuitem', { name: 'Move to…' }));
		await user.click(screen.getByRole('menuitemradio', { name: 'Work' }));
		expect(move).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole('menu')).not.toBeInTheDocument();
	});
});
