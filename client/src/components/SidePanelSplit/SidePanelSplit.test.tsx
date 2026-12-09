import { describe, expect, it, beforeEach, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import SidePanelSplit from './SidePanelSplit';
import useSidePanelDrag, { RESIZING_CLASS, clampSize, readSplit, sizeFromPointer, type SidePanelOptions } from './useSidePanelDrag';

const KEY = 'test-split';

function Harness({ options, open = true, overlay = false }: { options?: Partial<SidePanelOptions>; open?: boolean; overlay?: boolean }) {
	const split = useSidePanelDrag({
		side: 'end',
		defaultSize: 400,
		minSize: 200,
		maxSize: 900,
		collapseBelow: 120,
		storageKey: KEY,
		...options,
	});
	return (
		<SidePanelSplit split={split} paneId='side' label='Resize side panel' overlay={overlay} pane={open ? <p>pane content</p> : null}>
			<p>primary content</p>
		</SidePanelSplit>
	);
}

/** jsdom has no layout: give the split root a 1000px-wide box starting at x=0. */
function layout() {
	const root = screen.getByText('primary content').closest('.side-split') as HTMLDivElement;
	vi.spyOn(root, 'getBoundingClientRect').mockReturnValue({
		left: 0,
		right: 1000,
		top: 0,
		bottom: 600,
		width: 1000,
		height: 600,
	} as DOMRect);
	Object.defineProperty(root, 'clientWidth', { configurable: true, value: 1000 });
	return root;
}

function drag(divider: HTMLElement, to: number) {
	fireEvent.pointerDown(divider, { pointerId: 1, button: 0, clientX: 600 });
	fireEvent.pointerMove(divider, { pointerId: 1, clientX: to });
	fireEvent.pointerUp(divider, { pointerId: 1, clientX: to });
}

describe('side-split helpers', () => {
	it('clamps and rounds sizes', () => {
		expect(clampSize(50, 100, 500)).toBe(100);
		expect(clampSize(900, 100, 500)).toBe(500);
		expect(clampSize(250.6, 100, 500)).toBe(251);
	});

	it('measures the pane from the edge on its side', () => {
		expect(sizeFromPointer(700, { left: 0, right: 1000 }, 'end')).toBe(300);
		expect(sizeFromPointer(700, { left: 100, right: 1000 }, 'start')).toBe(600);
	});

	it('ignores malformed persisted values', () => {
		const fallback = { size: 400, collapsed: false };
		window.localStorage.setItem(KEY, '{not json');
		expect(readSplit(KEY, fallback, 200, 900)).toEqual(fallback);
		window.localStorage.setItem(KEY, JSON.stringify({ size: 'wide' }));
		expect(readSplit(KEY, fallback, 200, 900)).toEqual(fallback);
		window.localStorage.setItem(KEY, JSON.stringify({ size: 5000, collapsed: true }));
		expect(readSplit(KEY, fallback, 200, 900)).toEqual({ size: 900, collapsed: true });
	});
});

describe('SidePanelSplit', () => {
	beforeEach(() => window.localStorage.clear());

	it('renders a WAI-ARIA window splitter between the two sides', () => {
		render(<Harness />);
		const divider = screen.getByRole('separator', { name: 'Resize side panel' });
		expect(divider).toHaveAttribute('tabindex', '0');
		expect(divider).toHaveAttribute('aria-orientation', 'vertical');
		expect(divider).toHaveAttribute('aria-controls', 'side');
		expect(divider).toHaveAttribute('aria-valuenow', '400');
		expect(divider).toHaveAttribute('aria-valuemin', '0');
		expect(divider).toHaveAttribute('aria-valuemax', '900');
		expect(document.getElementById('side')).toHaveTextContent('pane content');
	});

	it('renders only the primary side without a pane, and no divider in overlay mode', () => {
		const { rerender } = render(<Harness open={false} />);
		expect(screen.queryByRole('separator')).not.toBeInTheDocument();
		expect(screen.queryByText('pane content')).not.toBeInTheDocument();
		rerender(<Harness overlay />);
		expect(screen.queryByRole('separator')).not.toBeInTheDocument();
		expect(screen.getByText('pane content')).toBeInTheDocument();
	});

	it('keeps the primary content mounted when the pane opens and closes', () => {
		const { rerender } = render(<Harness open={false} />);
		const primary = screen.getByText('primary content');
		rerender(<Harness open />);
		rerender(<Harness open={false} />);
		expect(screen.getByText('primary content')).toBe(primary);
	});

	it('drags with pointer capture, marks the page as resizing, and commits + persists on release', () => {
		render(<Harness />);
		const root = layout();
		const divider = screen.getByRole('separator');
		fireEvent.pointerDown(divider, { pointerId: 1, button: 0, clientX: 600 });
		expect(root).toHaveAttribute('data-resizing');
		expect(document.documentElement).toHaveClass(RESIZING_CLASS);
		fireEvent.pointerMove(divider, { pointerId: 1, clientX: 450 });
		fireEvent.pointerUp(divider, { pointerId: 1, clientX: 450 });
		expect(root).not.toHaveAttribute('data-resizing');
		expect(document.documentElement).not.toHaveClass(RESIZING_CLASS);
		expect(divider).toHaveAttribute('aria-valuenow', '550');
		expect(root.style.getPropertyValue('--side-split-size')).toBe('550px');
		expect(JSON.parse(window.localStorage.getItem(KEY) ?? '{}')).toEqual({ size: 550, collapsed: false });
	});

	it('writes the size in an animation frame while dragging, without waiting for release', () => {
		const frames: Array<(time: number) => void> = [];
		const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
			frames.push(callback);
			return frames.length;
		});
		render(<Harness />);
		const root = layout();
		const divider = screen.getByRole('separator');
		fireEvent.pointerDown(divider, { pointerId: 1, button: 0, clientX: 600 });
		fireEvent.pointerMove(divider, { pointerId: 1, clientX: 500 });
		fireEvent.pointerMove(divider, { pointerId: 1, clientX: 300 });
		expect(frames).toHaveLength(1); // one frame per burst of moves
		act(() => frames[0](0));
		expect(root.style.getPropertyValue('--side-split-size')).toBe('700px');
		expect(window.localStorage.getItem(KEY)).toBeNull(); // persisted only on release
		fireEvent.pointerUp(divider, { pointerId: 1, clientX: 300 });
		expect(JSON.parse(window.localStorage.getItem(KEY) ?? '{}')).toEqual({ size: 700, collapsed: false });
		raf.mockRestore();
	});

	it('ignores other pointers and non-primary buttons', () => {
		render(<Harness />);
		const root = layout();
		const divider = screen.getByRole('separator');
		fireEvent.pointerDown(divider, { pointerId: 1, button: 2, clientX: 600 });
		expect(root).not.toHaveAttribute('data-resizing');
		fireEvent.pointerDown(divider, { pointerId: 1, button: 0, clientX: 600 });
		fireEvent.pointerUp(divider, { pointerId: 2, clientX: 100 });
		expect(root).toHaveAttribute('data-resizing');
		fireEvent.pointerUp(divider, { pointerId: 1, clientX: 600 });
		expect(divider).toHaveAttribute('aria-valuenow', '400');
	});

	it('clamps drags to the min and max sizes', () => {
		render(<Harness />);
		layout();
		const divider = screen.getByRole('separator');
		drag(divider, 20); // 980px requested
		expect(divider).toHaveAttribute('aria-valuenow', '900');
		drag(divider, 830); // 170px: above the collapse threshold, below min
		expect(divider).toHaveAttribute('aria-valuenow', '200');
	});

	it('snap-collapses below the threshold and restores the previous size with Enter', () => {
		render(<Harness />);
		const root = layout();
		const divider = screen.getByRole('separator');
		drag(divider, 950); // 50px
		expect(root).toHaveAttribute('data-collapsed');
		expect(divider).toHaveAttribute('aria-valuenow', '0');
		expect(divider).toHaveAttribute('aria-valuetext', 'Collapsed');
		expect(screen.getByText('pane content')).toBeInTheDocument(); // stays mounted
		fireEvent.keyDown(divider, { key: 'Enter' });
		expect(root).not.toHaveAttribute('data-collapsed');
		expect(divider).toHaveAttribute('aria-valuenow', '400');
		fireEvent.keyDown(divider, { key: 'Enter' });
		expect(root).toHaveAttribute('data-collapsed');
	});

	it('steps with the arrow keys (Shift for bigger steps) and jumps with Home/End', () => {
		render(<Harness />);
		layout();
		const divider = screen.getByRole('separator');
		fireEvent.keyDown(divider, { key: 'ArrowLeft' }); // pane on the right grows
		expect(divider).toHaveAttribute('aria-valuenow', '416');
		fireEvent.keyDown(divider, { key: 'ArrowRight', shiftKey: true });
		expect(divider).toHaveAttribute('aria-valuenow', '352');
		fireEvent.keyDown(divider, { key: 'Home' });
		expect(divider).toHaveAttribute('aria-valuenow', '200');
		fireEvent.keyDown(divider, { key: 'End' });
		expect(divider).toHaveAttribute('aria-valuenow', '900');
		expect(JSON.parse(window.localStorage.getItem(KEY) ?? '{}')).toEqual({ size: 900, collapsed: false });
	});

	it('mirrors arrow keys when the pane is on the start side', () => {
		render(<Harness options={{ side: 'start' }} />);
		layout();
		const divider = screen.getByRole('separator');
		expect(screen.getByText('primary content').closest('.side-split')).toHaveAttribute('data-side', 'start');
		fireEvent.keyDown(divider, { key: 'ArrowRight' });
		expect(divider).toHaveAttribute('aria-valuenow', '416');
	});

	it('keeps End within the room the primary side needs', () => {
		render(<Harness options={{ minPrimary: 400 }} />);
		layout();
		const divider = screen.getByRole('separator');
		fireEvent.keyDown(divider, { key: 'End' });
		expect(divider).toHaveAttribute('aria-valuenow', '600');
	});

	it('resets to the default size on double-click', () => {
		render(<Harness />);
		layout();
		const divider = screen.getByRole('separator');
		drag(divider, 300);
		expect(divider).toHaveAttribute('aria-valuenow', '700');
		fireEvent.doubleClick(divider);
		expect(divider).toHaveAttribute('aria-valuenow', '400');
	});

	it('restores the persisted size after a remount', () => {
		const { unmount } = render(<Harness />);
		layout();
		drag(screen.getByRole('separator'), 400);
		unmount();
		render(<Harness />);
		expect(screen.getByRole('separator')).toHaveAttribute('aria-valuenow', '600');
	});
});
