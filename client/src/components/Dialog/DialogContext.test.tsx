import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DialogProvider, useDialog } from './DialogContext';

function Harness({ onResult }: { onResult: (value: unknown) => void }) {
	const dialog = useDialog();
	return (
		<>
			<button onClick={() => void dialog.confirm({ title: 'Delete file?', danger: true, confirmLabel: 'Delete' }).then(onResult)}>
				ask
			</button>
			<button
				onClick={() =>
					void dialog
						.prompt({ title: 'Rename', defaultValue: 'a.txt', validate: (v) => (v.trim() ? null : 'Name is required') })
						.then(onResult)
				}>
				rename
			</button>
			<button onClick={() => void dialog.confirm({ title: 'Publish', requireText: 'example.com' }).then(onResult)}>typed</button>
		</>
	);
}

describe('DialogProvider', () => {
	it('resolves confirm true/false', async () => {
		const results: unknown[] = [];
		render(
			<DialogProvider>
				<Harness onResult={(v) => results.push(v)} />
			</DialogProvider>,
		);
		await userEvent.click(screen.getByText('ask'));
		expect(screen.getByRole('dialog', { name: 'Delete file?' })).toBeInTheDocument();
		await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
		await userEvent.click(screen.getByText('ask'));
		await userEvent.keyboard('{Escape}');
		await screen.findByText('ask');
		expect(results).toEqual([true, false]);
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
	});
	it('validates prompt input and returns the value', async () => {
		const results: unknown[] = [];
		render(
			<DialogProvider>
				<Harness onResult={(v) => results.push(v)} />
			</DialogProvider>,
		);
		await userEvent.click(screen.getByText('rename'));
		const input = screen.getByRole('textbox');
		await userEvent.clear(input);
		await userEvent.click(screen.getByRole('button', { name: 'Save' }));
		expect(await screen.findByRole('alert')).toHaveTextContent('Name is required');
		await userEvent.type(input, 'b.txt{Enter}');
		expect(results).toEqual(['b.txt']);
	});
	it('requires typed confirmation text', async () => {
		const results: unknown[] = [];
		render(
			<DialogProvider>
				<Harness onResult={(v) => results.push(v)} />
			</DialogProvider>,
		);
		await userEvent.click(screen.getByText('typed'));
		const confirm = screen.getByRole('button', { name: 'Confirm' });
		expect(confirm).toBeDisabled();
		await userEvent.type(screen.getByRole('textbox'), 'example.com');
		expect(confirm).toBeEnabled();
		await userEvent.click(confirm);
		expect(results).toEqual([true]);
	});
});
