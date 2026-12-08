import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Pencil } from 'lucide-react';
import RowMenu from './RowMenu';

describe('RowMenu', () => {
	it('focuses the first item on open and returns focus to the trigger on Escape', async () => {
		const user = userEvent.setup();
		render(<RowMenu label='notes.txt' actions={[{ key: 'rename', label: 'Rename', icon: Pencil, run: vi.fn() }]} />);
		const trigger = screen.getByRole('button', { name: 'More actions for notes.txt' });
		await user.click(trigger);
		expect(screen.getByRole('menuitem', { name: 'Rename' })).toHaveFocus();
		await user.keyboard('{Escape}');
		expect(screen.queryByRole('menu')).not.toBeInTheDocument();
		expect(trigger).toHaveFocus();
	});

	it('runs the chosen action and closes', async () => {
		const user = userEvent.setup();
		const run = vi.fn();
		render(<RowMenu label='notes.txt' actions={[{ key: 'rename', label: 'Rename', icon: Pencil, run }]} />);
		await user.click(screen.getByRole('button', { name: 'More actions for notes.txt' }));
		await user.click(screen.getByRole('menuitem', { name: 'Rename' }));
		expect(run).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole('menu')).not.toBeInTheDocument();
	});
});
