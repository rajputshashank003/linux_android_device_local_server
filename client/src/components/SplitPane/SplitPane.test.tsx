import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SplitPane from './SplitPane';
import { clampRatio, firstPanePixels, keyboardRatio, parseStoredRatio, ratioBounds, ratioFromPointer } from './splitMath';

const KEY = 'test-split-ratio';

/** jsdom has no layout: give the root a 1001px-wide box and the separator 1px, so 1000px is shared. */
const layout = (root: HTMLElement, separator: HTMLElement | null) => {
	root.getBoundingClientRect = () => ({
		left: 100,
		top: 0,
		width: 1001,
		height: 400,
		right: 1101,
		bottom: 400,
		x: 100,
		y: 0,
		toJSON: () => ({}),
	});
	if (separator)
		separator.getBoundingClientRect = () => ({
			left: 0,
			top: 0,
			width: 1,
			height: 400,
			right: 1,
			bottom: 400,
			x: 0,
			y: 0,
			toJSON: () => ({}),
		});
};

const renderSplit = (props: Partial<React.ComponentProps<typeof SplitPane>> = {}) => {
	const view = render(
		<SplitPane
			orientation='horizontal'
			label='Resize panes'
			storageKey={KEY}
			minFirst={200}
			minSecond={200}
			first={<div>Left</div>}
			second={<div>Right</div>}
			{...props}
		/>,
	);
	const root = view.container.querySelector('.split') as HTMLElement;
	const separator = screen.queryByRole('separator');
	layout(root, separator);
	return { ...view, root, separator };
};

let frames: Array<(time: number) => void> = [];
const runFrames = () =>
	act(() => {
		const pending = frames;
		frames = [];
		pending.forEach((frame) => frame(0));
	});

beforeEach(() => {
	window.localStorage.clear();
	frames = [];
	vi.stubGlobal('requestAnimationFrame', (callback: (time: number) => void) => frames.push(callback));
	vi.stubGlobal('cancelAnimationFrame', () => undefined);
});
afterEach(() => {
	vi.unstubAllGlobals();
	document.documentElement.className = '';
});

describe('splitMath', () => {
	it('keeps both panes above their minimum and centres when they cannot both fit', () => {
		expect(ratioBounds(1000, 200, 300)).toEqual({ min: 0.2, max: 0.7 });
		expect(ratioBounds(300, 200, 200)).toEqual({ min: 0.5, max: 0.5 });
		expect(ratioBounds(0, 200, 200)).toEqual({ min: 0, max: 1 });
		expect(clampRatio(0.05, { min: 0.2, max: 0.8 })).toBe(0.2);
		expect(clampRatio(Number.NaN, { min: 0.2, max: 0.8 })).toBe(0.2);
	});

	it('rounds the first pane to whole pixels and follows the pointer with the separator centred', () => {
		expect(firstPanePixels(0.3333, 1000)).toBe(333);
		expect(ratioFromPointer(600.5, 100, 1000, 1)).toBe(0.5);
		expect(ratioFromPointer(-50, 100, 1000, 1)).toBe(0);
	});

	it('parses only finite stored ratios between 0 and 1', () => {
		expect(parseStoredRatio('0.3', 0.5)).toBe(0.3);
		expect(parseStoredRatio('', 0.5)).toBe(0.5);
		expect(parseStoredRatio('abc', 0.5)).toBe(0.5);
		expect(parseStoredRatio('7', 0.5)).toBe(0.5);
		expect(parseStoredRatio(null, 0.5)).toBe(0.5);
	});

	it('maps window-splitter keys for each orientation', () => {
		const base = { current: 0.5, bounds: { min: 0.2, max: 0.8 }, step: 0.02, restore: 0.6 };
		expect(keyboardRatio('ArrowRight', { ...base, orientation: 'horizontal' })).toBeCloseTo(0.52);
		expect(keyboardRatio('ArrowLeft', { ...base, orientation: 'horizontal', shift: true })).toBeCloseTo(0.4);
		expect(keyboardRatio('ArrowDown', { ...base, orientation: 'vertical' })).toBeCloseTo(0.52);
		expect(keyboardRatio('ArrowDown', { ...base, orientation: 'horizontal' })).toBeNull();
		expect(keyboardRatio('Home', { ...base, orientation: 'horizontal' })).toBe(0.2);
		expect(keyboardRatio('End', { ...base, orientation: 'horizontal' })).toBe(0.8);
		expect(keyboardRatio('Enter', { ...base, orientation: 'horizontal' })).toBe(0.2);
		expect(keyboardRatio('Enter', { ...base, current: 0.2, orientation: 'horizontal' })).toBe(0.6);
	});
});

describe('SplitPane', () => {
	it('exposes a WAI-ARIA window splitter', () => {
		const { separator } = renderSplit();
		expect(separator).toHaveAttribute('aria-label', 'Resize panes');
		expect(separator).toHaveAttribute('aria-orientation', 'vertical');
		expect(separator).toHaveAttribute('tabindex', '0');
		const controlled = document.getElementById(separator?.getAttribute('aria-controls') ?? '');
		expect(controlled).toHaveTextContent('Left');
	});

	it('renders a single pane without a separator, keeping the same first pane element', () => {
		const { rerender, container } = renderSplit({ second: null });
		expect(screen.queryByRole('separator')).not.toBeInTheDocument();
		const first = container.querySelector('[data-pane="first"]');
		rerender(<SplitPane orientation='horizontal' label='Resize panes' first={<div>Left</div>} second={<div>Right</div>} />);
		expect(container.querySelector('[data-pane="first"]')).toBe(first);
		expect(screen.getByRole('separator')).toBeInTheDocument();
	});

	it('drags with pointer capture, writes one frame at a time without re-rendering, and persists on pointerup', () => {
		const on_resize = vi.fn();
		const on_end = vi.fn();
		const { root, separator } = renderSplit({ onResize: on_resize, onResizeEnd: on_end });
		const sep = separator as HTMLElement;
		const capture = vi.fn();
		sep.setPointerCapture = capture;
		sep.releasePointerCapture = vi.fn();

		fireEvent.pointerDown(sep, { button: 0, pointerId: 7, clientX: 600 });
		expect(capture).toHaveBeenCalledWith(7);
		expect(root).toHaveAttribute('data-resizing', 'true');
		expect(document.documentElement).toHaveClass('split-resizing', 'split-resizing-horizontal');

		fireEvent.pointerMove(sep, { pointerId: 7, clientX: 400 });
		fireEvent.pointerMove(sep, { pointerId: 7, clientX: 450.5 });
		expect(frames).toHaveLength(1); // coalesced into one animation frame
		runFrames();
		expect(on_resize).toHaveBeenCalledTimes(1);
		expect(on_resize).toHaveBeenLastCalledWith(0.35);
		expect(root.style.getPropertyValue('--split-first')).toBe('350px');
		expect(sep).toHaveAttribute('aria-valuenow', '35');
		expect(window.localStorage.getItem(KEY)).toBeNull(); // nothing persisted mid-drag

		fireEvent.pointerUp(sep, { pointerId: 7, clientX: 450.5 });
		expect(root).not.toHaveAttribute('data-resizing');
		expect(document.documentElement).not.toHaveClass('split-resizing');
		expect(window.localStorage.getItem(KEY)).toBe('0.35');
		expect(on_end).toHaveBeenCalledWith(0.35);
	});

	it('keeps dragging when another pointer lifts (a second finger must not end the drag)', () => {
		const { root, separator } = renderSplit();
		const sep = separator as HTMLElement;
		fireEvent.pointerDown(sep, { button: 0, pointerId: 1, clientX: 600 });
		fireEvent.pointerUp(sep, { pointerId: 2, clientX: 100 });
		fireEvent.pointerCancel(sep, { pointerId: 2 });
		expect(root).toHaveAttribute('data-resizing', 'true');
		expect(window.localStorage.getItem(KEY)).toBeNull();
		fireEvent.pointerUp(sep, { pointerId: 1, clientX: 450.5 });
		expect(root).not.toHaveAttribute('data-resizing');
		expect(window.localStorage.getItem(KEY)).toBe('0.35');
	});

	it('clamps to the minimum sizes but stores the requested ratio', () => {
		const { root, separator } = renderSplit();
		const sep = separator as HTMLElement;
		fireEvent.pointerDown(sep, { button: 0, pointerId: 1, clientX: 600 });
		fireEvent.pointerUp(sep, { pointerId: 1, clientX: 150.5 });
		expect(root.style.getPropertyValue('--split-first')).toBe('200px');
		expect(window.localStorage.getItem(KEY)).toBe('0.05');
	});

	it('ignores non-primary buttons', () => {
		const { root, separator } = renderSplit();
		fireEvent.pointerDown(separator as HTMLElement, { button: 2, pointerId: 1, clientX: 600 });
		expect(root).not.toHaveAttribute('data-resizing');
	});

	it('restores the stored ratio and resets to 50/50 on double-click', () => {
		window.localStorage.setItem(KEY, '0.3');
		const { root, separator } = renderSplit();
		act(() => fireEvent.keyDown(separator as HTMLElement, { key: 'Tab' })); // unhandled keys change nothing
		expect(window.localStorage.getItem(KEY)).toBe('0.3');
		fireEvent.doubleClick(separator as HTMLElement);
		expect(window.localStorage.getItem(KEY)).toBe('0.5');
		expect(root.style.getPropertyValue('--split-first')).toBe('500px');
	});

	it('supports arrows, Home/End and Enter to collapse and restore', () => {
		const on_end = vi.fn();
		const { separator } = renderSplit({ onResizeEnd: on_end });
		const sep = separator as HTMLElement;
		fireEvent.keyDown(sep, { key: 'ArrowRight' });
		expect(sep).toHaveAttribute('aria-valuenow', '52');
		fireEvent.keyDown(sep, { key: 'End' });
		expect(sep).toHaveAttribute('aria-valuenow', '80');
		expect(sep).toHaveAttribute('aria-valuemax', '80');
		fireEvent.keyDown(sep, { key: 'Home' });
		expect(sep).toHaveAttribute('aria-valuenow', '20');
		expect(sep).toHaveAttribute('aria-valuemin', '20');
		fireEvent.keyDown(sep, { key: 'ArrowRight', shiftKey: true });
		expect(sep).toHaveAttribute('aria-valuenow', '30');
		fireEvent.keyDown(sep, { key: 'Enter' });
		expect(sep).toHaveAttribute('aria-valuenow', '20');
		fireEvent.keyDown(sep, { key: 'Enter' });
		expect(sep).toHaveAttribute('aria-valuenow', '30');
		expect(on_end).toHaveBeenCalledTimes(6);
		expect(window.localStorage.getItem(KEY)).toBe('0.3');
	});

	it('clears the global resizing state when unmounted mid-drag', () => {
		const { separator, unmount } = renderSplit();
		fireEvent.pointerDown(separator as HTMLElement, { button: 0, pointerId: 1, clientX: 600 });
		expect(document.documentElement).toHaveClass('split-resizing');
		unmount();
		expect(document.documentElement).not.toHaveClass('split-resizing');
	});
});
