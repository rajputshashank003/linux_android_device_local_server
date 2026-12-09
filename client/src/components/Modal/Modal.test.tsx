import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EmbeddedContext } from '../ToolPanel/embedded';
import Modal from './Modal';

describe('Modal', () => {
	it('keeps focus where the user put it when the parent re-renders with a new onClose', async () => {
		const { rerender } = render(
			<Modal title='Edit' onClose={() => undefined}>
				<input aria-label='First' />
				<input aria-label='Second' />
			</Modal>,
		);
		expect(screen.getByLabelText('Close')).toHaveFocus();
		await userEvent.click(screen.getByLabelText('Second'));
		rerender(
			<Modal title='Edit' onClose={() => undefined}>
				<input aria-label='First' />
				<input aria-label='Second' />
			</Modal>,
		);
		expect(screen.getByLabelText('Second')).toHaveFocus();
	});

	it('calls the latest onClose on Escape', async () => {
		const first = vi.fn();
		const latest = vi.fn();
		const { rerender } = render(
			<Modal title='Edit' onClose={first}>
				<p>Body</p>
			</Modal>,
		);
		rerender(
			<Modal title='Edit' onClose={latest}>
				<p>Body</p>
			</Modal>,
		);
		await userEvent.keyboard('{Escape}');
		expect(first).not.toHaveBeenCalled();
		expect(latest).toHaveBeenCalledTimes(1);
	});

	it('restores focus and body scroll when closed', () => {
		const trigger = document.createElement('button');
		document.body.appendChild(trigger);
		trigger.focus();
		const { unmount } = render(
			<Modal title='Edit' onClose={() => undefined}>
				<p>Body</p>
			</Modal>,
		);
		expect(document.body.style.overflow).toBe('hidden');
		unmount();
		expect(document.body.style.overflow).toBe('');
		expect(trigger).toHaveFocus();
		trigger.remove();
	});

	it('leaves page scrolling alone inside the tool side panel', () => {
		document.body.style.overflow = 'auto';
		const { unmount } = render(
			<EmbeddedContext.Provider value>
				<Modal title='Preview' onClose={vi.fn()}>
					body
				</Modal>
			</EmbeddedContext.Provider>,
		);
		expect(screen.getByRole('dialog')).toBeInTheDocument();
		expect(document.body.style.overflow).toBe('auto');
		unmount();
		expect(document.body.style.overflow).toBe('auto');
	});
});
