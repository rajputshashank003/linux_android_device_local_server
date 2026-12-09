import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { readStorage, writeStorage } from '../../utils/storage';
import {
	clampRatio,
	firstPanePixels,
	keyboardRatio,
	parseStoredRatio,
	ratioBounds,
	ratioFromPointer,
	toPercent,
	type RatioBounds,
	type SplitOrientation,
} from './splitMath';

export type SplitDragOptions = {
	orientation: SplitOrientation;
	/** localStorage key for the requested ratio; omit to keep it in memory only. */
	storageKey?: string;
	defaultRatio?: number;
	/** Minimum sizes in px; the ratio is clamped so neither pane gets smaller (unless the container cannot fit both). */
	minFirst?: number;
	minSecond?: number;
	/** Keyboard step as a ratio (default 2%; Shift ×5). */
	step?: number;
	/** Every applied frame while dragging (no React state is involved). Keep it cheap. */
	onResize?: (ratio: number) => void;
	/** Once per gesture/keypress, after the ratio is committed and persisted. */
	onResizeEnd?: (ratio: number) => void;
	/** Pointer down on the separator (e.g. to pause expensive work). */
	onResizeStart?: () => void;
};

type Drag = { pointerId: number; start: number; total: number; separator: number; point: number };

const RESIZING_CLASS = 'split-resizing';

/**
 * Drag, keyboard and persistence for `SplitPane`. During a drag nothing goes through React: pointer moves only
 * record the coordinate, and one requestAnimationFrame per frame writes `--split-first` (whole px) on the root.
 * The ratio is committed (state callback + localStorage) on pointerup. The requested, unclamped ratio is stored,
 * so a narrow window does not permanently shrink a pane the user made wide.
 */
const useSplitDrag = ({
	orientation,
	storageKey,
	defaultRatio = 0.5,
	minFirst = 0,
	minSecond = 0,
	step = 0.02,
	onResize,
	onResizeEnd,
	onResizeStart,
}: SplitDragOptions) => {
	const rootRef = useRef<HTMLDivElement>(null);
	const separatorRef = useRef<HTMLDivElement>(null);
	const requestedRef = useRef(storageKey ? parseStoredRatio(readStorage(storageKey, ''), defaultRatio) : defaultRatio);
	const appliedRef = useRef(requestedRef.current);
	const restoreRef = useRef(defaultRatio);
	const dragRef = useRef<Drag | null>(null);
	const frameRef = useRef(0);
	const callbacks = useRef({ onResize, onResizeEnd, onResizeStart });
	callbacks.current = { onResize, onResizeEnd, onResizeStart };
	const horizontal = orientation === 'horizontal';

	const measure = useCallback((): { start: number; total: number; separator: number } => {
		const root = rootRef.current;
		const rect = root?.getBoundingClientRect();
		const sep = separatorRef.current?.getBoundingClientRect();
		const separator = sep ? (horizontal ? sep.width : sep.height) : 0;
		if (!rect) return { start: 0, total: 0, separator };
		return { start: horizontal ? rect.left : rect.top, total: (horizontal ? rect.width : rect.height) - separator, separator };
	}, [horizontal]);

	const bounds = useCallback((total: number): RatioBounds => ratioBounds(total, minFirst, minSecond), [minFirst, minSecond]);

	/** Writes the clamped ratio straight to the DOM: a CSS variable in whole px plus the ARIA values. */
	const apply = useCallback(
		(total?: number): number => {
			const size = total ?? measure().total;
			const limits = bounds(size);
			const ratio = size > 0 ? clampRatio(requestedRef.current, limits) : requestedRef.current;
			appliedRef.current = ratio;
			const root = rootRef.current;
			if (root && size > 0) root.style.setProperty('--split-first', `${firstPanePixels(ratio, size)}px`);
			else root?.style.removeProperty('--split-first'); // not laid out yet: CSS falls back to the ratio
			root?.style.setProperty('--split-ratio', String(ratio));
			const separator = separatorRef.current;
			if (separator) {
				separator.setAttribute('aria-valuenow', String(toPercent(ratio)));
				separator.setAttribute('aria-valuemin', String(toPercent(limits.min)));
				separator.setAttribute('aria-valuemax', String(toPercent(limits.max)));
			}
			return ratio;
		},
		[bounds, measure],
	);

	const commit = useCallback(
		(requested: number) => {
			requestedRef.current = requested;
			const ratio = apply();
			if (storageKey) writeStorage(storageKey, String(Math.round(requested * 10000) / 10000));
			callbacks.current.onResizeEnd?.(ratio);
		},
		[apply, storageKey],
	);

	// First layout, and re-clamp whenever the container itself changes size (window resize, sidebar, fullscreen).
	useLayoutEffect(() => {
		apply();
		const root = rootRef.current;
		if (!root || typeof ResizeObserver === 'undefined') return undefined;
		let frame = 0;
		const observer = new ResizeObserver(() => {
			if (dragRef.current || frame) return;
			frame = window.requestAnimationFrame(() => {
				frame = 0;
				apply();
			});
		});
		observer.observe(root);
		return () => {
			window.cancelAnimationFrame(frame);
			observer.disconnect();
		};
	}, [apply]);

	const setResizing = useCallback(
		(on: boolean) => {
			const root = rootRef.current;
			const html = document.documentElement;
			if (on) {
				root?.setAttribute('data-resizing', 'true');
				html.classList.add(RESIZING_CLASS, `${RESIZING_CLASS}-${orientation}`);
			} else {
				root?.removeAttribute('data-resizing');
				html.classList.remove(RESIZING_CLASS, `${RESIZING_CLASS}-${orientation}`);
			}
		},
		[orientation],
	);

	const end = useCallback(
		(event?: React.PointerEvent<HTMLDivElement>) => {
			const drag = dragRef.current;
			// Only the pointer that started the drag ends it (a second finger lifting must not).
			if (!drag || (event && event.pointerId !== drag.pointerId)) return;
			// pointerup carries the final position; cancel / lost-capture keep the last frame's.
			if (event?.type === 'pointerup') drag.point = horizontal ? event.clientX : event.clientY;
			dragRef.current = null;
			window.cancelAnimationFrame(frameRef.current);
			frameRef.current = 0;
			try {
				separatorRef.current?.releasePointerCapture?.(drag.pointerId);
			} catch {
				/* already released */
			}
			setResizing(false);
			commit(ratioFromPointer(drag.point, drag.start, drag.total, drag.separator));
		},
		[commit, horizontal, setResizing],
	);

	// Never leave the page stuck in "resizing" (global cursor, no selection) if we unmount mid-drag.
	useEffect(
		() => () => {
			window.cancelAnimationFrame(frameRef.current);
			if (dragRef.current) setResizing(false);
			dragRef.current = null;
		},
		[setResizing],
	);

	const onPointerDown = useCallback(
		(event: React.PointerEvent<HTMLDivElement>) => {
			if (event.button !== 0 || dragRef.current) return;
			event.preventDefault(); // no text selection, no focus jump away from the separator
			const { start, total, separator } = measure();
			if (!(total > 0)) return;
			try {
				event.currentTarget.setPointerCapture?.(event.pointerId);
			} catch {
				/* capture is best effort (synthetic events) */
			}
			const point = horizontal ? event.clientX : event.clientY;
			dragRef.current = { pointerId: event.pointerId, start, total, separator, point };
			setResizing(true);
			callbacks.current.onResizeStart?.();
		},
		[horizontal, measure, setResizing],
	);

	const onPointerMove = useCallback(
		(event: React.PointerEvent<HTMLDivElement>) => {
			const drag = dragRef.current;
			if (!drag || event.pointerId !== drag.pointerId) return;
			drag.point = horizontal ? event.clientX : event.clientY;
			if (frameRef.current) return; // at most one layout write per frame
			frameRef.current = window.requestAnimationFrame(() => {
				frameRef.current = 0;
				const current = dragRef.current;
				if (!current) return;
				requestedRef.current = ratioFromPointer(current.point, current.start, current.total, current.separator);
				callbacks.current.onResize?.(apply(current.total));
			});
		},
		[apply, horizontal],
	);

	const onKeyDown = useCallback(
		(event: React.KeyboardEvent<HTMLDivElement>) => {
			const limits = bounds(measure().total);
			const current = appliedRef.current;
			const next = keyboardRatio(event.key, {
				current,
				bounds: limits,
				orientation,
				step,
				shift: event.shiftKey,
				restore: restoreRef.current,
			});
			if (next === null) return;
			event.preventDefault();
			if (event.key === 'Enter' && next <= limits.min && current > limits.min) restoreRef.current = current;
			commit(next);
		},
		[bounds, commit, measure, orientation, step],
	);

	const reset = useCallback(() => commit(defaultRatio), [commit, defaultRatio]);

	return {
		rootRef,
		separatorRef,
		reset,
		/** Re-measures and re-applies the ratio (call after the separator mounts or the layout mode changes). */
		refresh: apply,
		separatorHandlers: {
			onPointerDown,
			onPointerMove,
			onPointerUp: end,
			onPointerCancel: end,
			onLostPointerCapture: end,
			onKeyDown,
			onDoubleClick: reset,
		},
		initialRatio: appliedRef.current,
	};
};

export default useSplitDrag;
