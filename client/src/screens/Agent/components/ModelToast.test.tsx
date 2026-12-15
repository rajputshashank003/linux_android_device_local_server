import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'react-hot-toast';
import { ActionToast, promptLocalModel } from './ModelToast';

const props = {
	id: 'model-action',
	message: 'Llama isn’t loaded yet. Load it to send your message.',
	actionLabel: 'Load model',
	busyLabel: 'Loading…',
	doneText: 'Llama is ready. Press Send to send your message.',
	failedText: 'Could not load Llama.',
};

describe('ActionToast', () => {
	afterEach(() => vi.restoreAllMocks());

	it('shows a spinner while the action runs, then success, then closes itself', async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		const dismiss = vi.spyOn(toast, 'dismiss');
		let finish: (ok: boolean) => void = () => undefined;
		const action = vi.fn(() => new Promise<boolean>((resolve) => (finish = resolve)));
		render(<ActionToast {...props} action={action} />);
		await userEvent.click(screen.getByRole('button', { name: 'Load model' }));
		const busy = screen.getByRole('button', { name: 'Loading…' });
		expect(busy).toBeDisabled();
		expect(busy).toHaveAttribute('aria-busy', 'true');
		expect(screen.queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument(); // cannot be lost mid-load
		await act(async () => finish(true));
		expect(screen.getByText(props.doneText)).toBeInTheDocument();
		expect(dismiss).not.toHaveBeenCalled();
		act(() => vi.advanceTimersByTime(3500));
		expect(dismiss).toHaveBeenCalledWith('model-action');
		vi.useRealTimers();
	});

	it('stays up with Retry when the action fails or throws', async () => {
		const action = vi.fn().mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce(true);
		render(<ActionToast {...props} action={action} />);
		await userEvent.click(screen.getByRole('button', { name: 'Load model' }));
		expect(await screen.findByText(props.failedText)).toBeInTheDocument();
		await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
		expect(await screen.findByText(props.failedText)).toBeInTheDocument();
		await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
		expect(await screen.findByText(props.doneText)).toBeInTheDocument();
		expect(action).toHaveBeenCalledTimes(3);
	});

	it('can be dismissed before or after the action', async () => {
		const dismiss = vi.spyOn(toast, 'dismiss');
		render(<ActionToast {...props} action={vi.fn()} />);
		await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
		expect(dismiss).toHaveBeenCalledWith('model-action');
	});
});

describe('promptLocalModel', () => {
	it('offers Load model for an installed model and one toast at a time', () => {
		const custom = vi.spyOn(toast, 'custom').mockReturnValue('id');
		const message = promptLocalModel({ id: 'm', label: 'Llama', installed: true } as never, null, { activate: vi.fn(), download: vi.fn() });
		expect(message).toBe('Llama isn’t loaded yet. Load it to send your message.');
		expect(custom).toHaveBeenCalledWith(expect.any(Function), { id: 'model-action', duration: Infinity });
	});

	it('only informs (no action, times out) while a model is already loading', () => {
		const custom = vi.spyOn(toast, 'custom').mockReturnValue('id');
		promptLocalModel({ id: 'm', label: 'Llama', installed: true } as never, { loadState: { loading: true } } as never, {
			activate: vi.fn(),
			download: vi.fn(),
		});
		expect(custom).toHaveBeenCalledWith(expect.any(Function), { id: 'model-action', duration: 5500 });
	});
});
