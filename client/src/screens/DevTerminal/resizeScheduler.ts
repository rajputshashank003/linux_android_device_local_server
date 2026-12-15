/**
 * Fit-and-report scheduling for one xterm in a resizable pane.
 *
 * - The local fit (xterm reflow) runs at most once per animation frame, however many resize events arrive
 *   (ResizeObserver during a divider drag, window/visualViewport resizes, fullscreen).
 * - It never runs while the host has no size (hidden pane, collapsed panel, display:none): FitAddon would clamp
 *   the grid to 2×1 and the shell would be told to draw into two columns.
 * - The PTY is told about the new size only once it settles (`settleMs`) and only if cols/rows actually changed,
 *   so a drag does not send a SIGWINCH storm that makes full-screen programs redraw (and smear scrollback) every frame.
 * - While the user is typing, a change of only a row or two (a phone keyboard's suggestion strip appearing or
 *   hiding) waits until typing pauses: each one would make a full-screen program like Codex repaint everything.
 *   Width changes, rotation and the keyboard opening or closing (many rows) still go out after `settleMs`.
 */

export type GridSize = { cols: number; rows: number };

export type ResizeSchedulerOptions = {
	/** True only when the host is laid out with a real, non-zero size. */
	canFit: () => boolean;
	/** Runs the local fit and returns the resulting grid (null when it could not fit). */
	fit: () => GridSize | null;
	/** Sends the settled size to the PTY. */
	report: (size: GridSize) => void;
	settleMs?: number;
	now?: () => number;
	requestFrame?: (callback: () => void) => number;
	cancelFrame?: (id: number) => void;
};

export type ResizeScheduler = {
	/** Coalesces into the next animation frame. */
	schedule: () => void;
	/** The user typed: small height changes wait until typing pauses. */
	typed: () => void;
	/** Fits right away; with `reportNow` the size also goes to the PTY at once (first fit, before the socket attaches). */
	fitNow: (reportNow?: boolean) => void;
	dispose: () => void;
};

export const RESIZE_SETTLE_MS = 180;
/** A height change of at most this many rows, with the same width, waits while the user types. */
export const MINOR_ROWS = 2;
/** How long typing must pause before a held height change is sent. */
export const TYPING_HOLD_MS = 800;

const keyOf = (size: GridSize): string => `${size.cols}x${size.rows}`;

export const createResizeScheduler = ({
	canFit,
	fit,
	report,
	settleMs = RESIZE_SETTLE_MS,
	now = () => Date.now(),
	requestFrame = (callback) => window.requestAnimationFrame(callback),
	cancelFrame = (id) => window.cancelAnimationFrame(id),
}: ResizeSchedulerOptions): ResizeScheduler => {
	let frame = 0;
	let timer = 0;
	let reported = '';
	let reportedSize: GridSize | null = null;
	let pending: GridSize | null = null;
	let typedAt = -Infinity;
	let disposed = false;

	const isMinor = (size: GridSize): boolean =>
		Boolean(reportedSize) && size.cols === reportedSize?.cols && Math.abs(size.rows - (reportedSize?.rows ?? 0)) <= MINOR_ROWS;

	const send = (): void => {
		window.clearTimeout(timer);
		timer = 0;
		const size = pending;
		pending = null;
		if (!size || disposed || keyOf(size) === reported) return;
		reported = keyOf(size);
		reportedSize = size;
		report(size);
	};

	const flush = (): void => {
		const wait = typedAt + TYPING_HOLD_MS - now();
		if (pending && wait > 0 && isMinor(pending)) {
			window.clearTimeout(timer);
			timer = window.setTimeout(flush, wait);
			return;
		}
		send();
	};

	const run = (): boolean => {
		frame = 0;
		if (disposed || !canFit()) return false;
		const size = fit();
		if (!size || size.cols < 1 || size.rows < 1) return false;
		window.clearTimeout(timer);
		timer = 0;
		if (keyOf(size) === reported) {
			pending = null; // back where the PTY already is: nothing to send
			return true;
		}
		pending = size;
		timer = window.setTimeout(flush, settleMs);
		return true;
	};

	return {
		schedule: () => {
			if (disposed || frame) return;
			frame = requestFrame(() => void run());
		},
		typed: () => {
			typedAt = now();
		},
		fitNow: (reportNow = false) => {
			if (frame) cancelFrame(frame);
			if (run() && reportNow) send();
		},
		dispose: () => {
			disposed = true;
			if (frame) cancelFrame(frame);
			window.clearTimeout(timer);
			frame = 0;
			pending = null;
		},
	};
};
