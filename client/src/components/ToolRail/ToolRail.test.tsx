import { describe, expect, it, vi, afterEach } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TOOLS } from '../ToolPanel/tools';
import ToolRail, { type RailTool } from './ToolRail';

const tools: RailTool[] = TOOLS.slice(0, 4).map((tool) => ({ ...tool, current: tool.id === 'files' }));

function renderRail(props: Partial<React.ComponentProps<typeof ToolRail>> = {}) {
	const handlers = { onOpen: vi.fn(), onClose: vi.fn(), onTogglePin: vi.fn(), onDismiss: vi.fn() };
	render(<ToolRail tools={tools} openId={null} {...handlers} {...props} />);
	return { ...handlers, nav: screen.getByRole('navigation', { name: 'Tools' }) };
}

describe('ToolRail', () => {
	afterEach(() => vi.useRealTimers());

	it('lists tools as labelled buttons and opens one beside the page', async () => {
		const { onOpen } = renderRail();
		await userEvent.click(screen.getByRole('button', { name: 'Open Terminal beside this page' }));
		expect(onOpen).toHaveBeenCalledWith('terminal');
	});

	it("disables the current page's own tool", async () => {
		const { onOpen } = renderRail();
		const files = screen.getByRole('button', { name: 'Files (this page)' });
		expect(files).toHaveAttribute('aria-disabled', 'true');
		await userEvent.click(files);
		expect(onOpen).not.toHaveBeenCalled();
	});

	it('marks the open tool as pressed, links it to the panel and offers a close button', async () => {
		const { onClose } = renderRail({ openId: 'agentic' });
		const agentic = screen.getByRole('button', { name: 'Open Agentic beside this page' });
		expect(agentic).toHaveAttribute('aria-pressed', 'true');
		expect(agentic).toHaveAttribute('aria-controls', 'tool-panel');
		expect(screen.getByRole('button', { name: 'Open Terminal beside this page' })).toHaveAttribute('aria-pressed', 'false');
		await userEvent.click(screen.getByRole('button', { name: 'Close Agentic' }));
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it('peeks the labels after a short mouse hover and hides them on leave', () => {
		vi.useFakeTimers();
		const { nav } = renderRail();
		expect(nav).not.toHaveAttribute('data-expanded');
		fireEvent.pointerEnter(nav, { pointerType: 'mouse' });
		expect(nav).not.toHaveAttribute('data-expanded'); // not on a pass-through
		act(() => vi.advanceTimersByTime(150));
		expect(nav).toHaveAttribute('data-expanded');
		fireEvent.pointerLeave(nav, { pointerType: 'mouse' });
		expect(nav).not.toHaveAttribute('data-expanded');
	});

	it('does not peek for touch', () => {
		vi.useFakeTimers();
		const { nav } = renderRail();
		fireEvent.pointerEnter(nav, { pointerType: 'touch' });
		act(() => vi.advanceTimersByTime(500));
		expect(nav).not.toHaveAttribute('data-expanded');
	});

	it('peeks for keyboard focus, closes on Escape and when focus leaves', async () => {
		const { nav } = renderRail();
		await userEvent.tab();
		expect(nav).toHaveAttribute('data-expanded');
		await userEvent.keyboard('{Escape}');
		expect(nav).not.toHaveAttribute('data-expanded');
		await userEvent.tab();
		expect(nav).toHaveAttribute('data-expanded');
		act(() => (document.activeElement as HTMLElement).blur());
		expect(nav).not.toHaveAttribute('data-expanded');
	});

	it('pins open with a pressed toggle', async () => {
		const { onTogglePin, nav } = renderRail({ pinned: true });
		const pin = screen.getByRole('button', { name: 'Collapse tool sidebar' });
		expect(pin).toHaveAttribute('aria-pressed', 'true');
		expect(nav).toHaveAttribute('data-pinned');
		expect(nav).toHaveAttribute('data-expanded');
		await userEvent.click(pin);
		expect(onTogglePin).toHaveBeenCalledTimes(1);
	});

	it('as a drawer: always expanded, no pin, and dismissed after a choice or Escape', async () => {
		const { onOpen, onDismiss, nav } = renderRail({ variant: 'drawer' });
		expect(nav).toHaveAttribute('data-expanded');
		expect(screen.queryByRole('button', { name: /tool sidebar/ })).not.toBeInTheDocument();
		await userEvent.click(screen.getByRole('button', { name: 'Open Clipboard beside this page' }));
		expect(onOpen).toHaveBeenCalledWith('clipboard');
		expect(onDismiss).toHaveBeenCalledTimes(1);
		screen.getByRole('button', { name: 'Open Terminal beside this page' }).focus();
		await userEvent.keyboard('{Escape}');
		expect(onDismiss).toHaveBeenCalledTimes(2);
	});

	it('as a drawer: takes focus on open and closes on Escape even when focus is outside it', async () => {
		const outside = document.createElement('button');
		document.body.appendChild(outside);
		const { onDismiss, nav } = renderRail({ variant: 'drawer' });
		const first = within(nav)
			.getAllByRole('button')
			.find((button) => !(button as HTMLButtonElement).disabled);
		expect(first).toHaveFocus();
		outside.focus();
		await userEvent.keyboard('{Escape}');
		expect(onDismiss).toHaveBeenCalledTimes(1);
		outside.remove();
	});
});
