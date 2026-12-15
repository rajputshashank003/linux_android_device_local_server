import { describe, expect, it } from 'vitest';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SearchField from './SearchField';

const Harness = ({ onKeyDown }: { onKeyDown?: (event: React.KeyboardEvent<HTMLInputElement>) => void }) => {
	const [value, setValue] = useState('');
	return (
		<SearchField
			value={value}
			onChange={setValue}
			label='Search files'
			placeholder='Search all files'
			hint={<kbd>/</kbd>}
			onKeyDown={onKeyDown}
		/>
	);
};

describe('SearchField', () => {
	it('types, shows a clear button instead of the hint, and clears with focus kept', async () => {
		render(<Harness />);
		const box = screen.getByRole('searchbox', { name: 'Search files' });
		expect(screen.getByText('/')).toBeInTheDocument();
		await userEvent.type(box, 'report');
		expect(box).toHaveValue('report');
		expect(screen.queryByText('/')).not.toBeInTheDocument();
		await userEvent.click(screen.getByRole('button', { name: 'Clear search' }));
		expect(box).toHaveValue('');
		expect(box).toHaveFocus();
	});

	it('clears on Escape unless the caller handles the key', async () => {
		render(<Harness />);
		const box = screen.getByRole('searchbox');
		await userEvent.type(box, 'abc{Escape}');
		expect(box).toHaveValue('');
	});

	it('lets the caller take over Escape', async () => {
		const handled = (event: React.KeyboardEvent<HTMLInputElement>) => {
			if (event.key === 'Escape') event.preventDefault();
		};
		render(<Harness onKeyDown={handled} />);
		const box = screen.getByRole('searchbox');
		await userEvent.type(box, 'abc{Escape}');
		expect(box).toHaveValue('abc');
	});
});
