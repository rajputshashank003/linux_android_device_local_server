import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { readStorage, writeStorage } from '../../utils/storage';

/** Which side of the divider the sized pane sits on. */
export type PanelSide = 'start' | 'end';

export type SidePanelOptions = {
	side: PanelSide;
	defaultSize: number;
	minSize: number;
	maxSize: number;

	/** Pointer sizes below this snap the pane collapsed; 0 disables collapsing by drag. */
	collapseBelow?: number;
	/** Keyboard step in px (Shift multiplies by 4). */
	step?: number;
	/** The primary side never shrinks below this (enforced in CSS and for End). */
	minPrimary?: number;
	/** localStorage key for the requested size and collapsed flag. */
	storageKey?: string;
};

export type SidePanelState = { size: number; collapsed: boolean };

export type SidePanelController = {
	size: number;
	collapsed: boolean;
	side: PanelSide;
	minSize: number;
	maxSize: number;
	minPrimary: number;
	rootRef: React.RefObject<HTMLDivElement>;
	dividerProps: {
		ref: React.RefObject<HTMLDivElement>;
		onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
		onPointerMove: (event: React.PointerEvent<HTMLDivElement>) => void;
		onPointerUp: (event: React.PointerEvent<HTMLDivElement>) => void;
		onPointerCancel: (event: React.PointerEvent<HTMLDivElement>) => void;
		onLostPointerCapture: (event: React.PointerEvent<HTMLDivElement>) => void;
		onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => void;
		onDoubleClick: () => void;
	};
	setSize: (size: number) => void;
	collapse: () => void;
	restore: () => void;
	reset: () => void;
};

export const RESIZING_CLASS = 'side-split-resizing';

export const clampSize = (value: number, min: number, max: number): number => Math.round(Math.min(max, Math.max(min, value)));

/** Reads a persisted split; anything malformed falls back to the default, and sizes are clamped to the hard bounds. */
export const readSplit = (key: string | undefined, fallback: SidePanelState, min: number, max: number): SidePanelState => {
	if (!key) return fallback;
	try {
		const parsed = JSON.parse(readStorage(key)) as Partial<SidePanelState> | null;
		if (!parsed || typeof parsed.size !== 'number' || !Number.isFinite(parsed.size)) return fallback;
		return { size: clampSize(parsed.size, min, max), collapsed: parsed.collapsed === true };
	} catch {
		return fallback;
	}
};

/** Pane size for a pointer position: distance from the container edge on the pane's side. */
export const sizeFromPointer = (clientX: number, rect: { left: number; right: number }, side: PanelSide): number =>
	side === 'end' ? rect.right - clientX : clientX - rect.left;

/**
 * Pointer + keyboard logic for a WAI-ARIA window splitter. Dragging never sets React state per move:
 * pointermove only records the position, one animation frame writes `--side-split-size` on the root, and the
 * size is committed (and persisted) on pointerup. The persisted value is the requested size clamped only
 * to the hard min/max; the container-relative limit is applied in CSS so the px size survives window resizes.
 */
const useSidePanelDrag = (options: SidePanelOptions): SidePanelController => {
	const { side, defaultSize, minSize, maxSize, collapseBelow = 0, step = 16, minPrimary = 0, storageKey } = options;
	const [state, setState] = useState<SidePanelState>(() =>
		readSplit(storageKey, { size: clampSize(defaultSize, minSize, maxSize), collapsed: false }, minSize, maxSize),
	);
	const rootRef = useRef<HTMLDivElement>(null);
	const dividerRef = useRef<HTMLDivElement>(null);
	const drag = useRef<{ pointerId: number; clientX: number; frame: number; next: SidePanelState } | null>(null);
	const stateRef = useRef(state);
	stateRef.current = state;

	const commit = useCallback(
		(next: SidePanelState) => {
			setState(next);
			if (storageKey) writeStorage(storageKey, JSON.stringify(next));
		},
		[storageKey],
	);

	const fromPointer = useCallback(
		(clientX: number): SidePanelState => {
			const root = rootRef.current;
			if (!root) return stateRef.current;
			const raw = sizeFromPointer(clientX, root.getBoundingClientRect(), side);
			if (collapseBelow > 0 && raw < collapseBelow) return { size: stateRef.current.size, collapsed: true };
			return { size: clampSize(raw, minSize, maxSize), collapsed: false };
		},
		[collapseBelow, maxSize, minSize, side],
	);

	/** Writes a size straight to the DOM (no React render) while dragging. */
	const paint = useCallback((next: SidePanelState) => {
		const root = rootRef.current;
		if (root) {
			root.style.setProperty('--side-split-size', `${next.size}px`);
			root.toggleAttribute('data-collapsed', next.collapsed);
		}
		const divider = dividerRef.current;
		if (divider) {
			divider.setAttribute('aria-valuenow', String(next.collapsed ? 0 : next.size));
			divider.setAttribute('aria-valuetext', next.collapsed ? 'Collapsed' : `${next.size} pixels`);
		}
	}, []);

	const endDrag = useCallback(
		(event: React.PointerEvent<HTMLDivElement>) => {
			const current = drag.current;
			if (!current || current.pointerId !== event.pointerId) return;
			drag.current = null;
			window.cancelAnimationFrame(current.frame);
			const next = fromPointer(current.clientX);
			paint(next);
			try {
				if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
			} catch {
				/* capture already gone */
			}
			rootRef.current?.removeAttribute('data-resizing');
			document.documentElement.classList.remove(RESIZING_CLASS);
			commit(next);
		},
		[commit, fromPointer, paint],
	);

	const dividerProps = useMemo<SidePanelController['dividerProps']>(
		() => ({
			ref: dividerRef,
			onPointerDown: (event) => {
				if (event.button !== 0 || drag.current) return;
				event.preventDefault();
				const target = event.currentTarget;
				try {
					target.setPointerCapture?.(event.pointerId);
				} catch {
					/* synthetic pointer without capture support */
				}
				target.focus({ preventScroll: true });
				drag.current = { pointerId: event.pointerId, clientX: event.clientX, frame: 0, next: stateRef.current };
				rootRef.current?.setAttribute('data-resizing', '');
				document.documentElement.classList.add(RESIZING_CLASS);
			},
			onPointerMove: (event) => {
				const current = drag.current;
				if (!current || current.pointerId !== event.pointerId) return;
				current.clientX = event.clientX;
				if (current.frame) return;
				current.frame = window.requestAnimationFrame(() => {
					current.frame = 0;
					if (drag.current !== current) return;
					current.next = fromPointer(current.clientX);
					paint(current.next);
				});
			},
			onPointerUp: endDrag,
			onPointerCancel: endDrag,
			onLostPointerCapture: endDrag,
			onKeyDown: (event) => {
				const current = stateRef.current;
				const big = event.shiftKey ? step * 4 : step;
				const root = rootRef.current;
				const available = root ? root.clientWidth - minPrimary : 0;
				const upper = available > minSize ? Math.min(maxSize, available) : maxSize;
				let next: SidePanelState | null = null;
				if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
					// The divider moves with the arrow; the pane grows when the divider moves away from it.
					const towardPane = (event.key === 'ArrowLeft') === (side === 'start');
					const size = current.collapsed ? current.size : current.size + (towardPane ? -big : big);
					next = { size: clampSize(size, minSize, upper), collapsed: false };
				} else if (event.key === 'Home') next = { size: minSize, collapsed: false };
				else if (event.key === 'End') next = { size: clampSize(upper, minSize, maxSize), collapsed: false };
				else if (event.key === 'Enter') next = { size: current.size, collapsed: !current.collapsed };
				if (!next) return;
				event.preventDefault();
				commit(next);
			},
			onDoubleClick: () => commit({ size: clampSize(defaultSize, minSize, maxSize), collapsed: false }),
		}),
		[commit, defaultSize, endDrag, fromPointer, maxSize, minPrimary, minSize, paint, side, step],
	);

	// A drag interrupted by unmount must not leave the page with a resize cursor.
	useEffect(
		() => () => {
			if (drag.current) window.cancelAnimationFrame(drag.current.frame);
			document.documentElement.classList.remove(RESIZING_CLASS);
		},
		[],
	);

	return {
		size: state.size,
		collapsed: state.collapsed,
		side,
		minSize,
		maxSize,
		minPrimary,
		rootRef,
		dividerProps,
		setSize: useCallback(
			(size: number) => commit({ size: clampSize(size, minSize, maxSize), collapsed: false }),
			[commit, maxSize, minSize],
		),
		collapse: useCallback(() => commit({ size: stateRef.current.size, collapsed: true }), [commit]),
		restore: useCallback(() => commit({ size: stateRef.current.size, collapsed: false }), [commit]),
		reset: useCallback(
			() => commit({ size: clampSize(defaultSize, minSize, maxSize), collapsed: false }),
			[commit, defaultSize, maxSize, minSize],
		),
	};
};

export default useSidePanelDrag;
