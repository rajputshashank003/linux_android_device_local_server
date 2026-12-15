import { touchScrollStep } from './helpers';

/** Finger speed (px/ms) needed at lift-off to keep scrolling with momentum. */
export const MOMENTUM_MIN_VELOCITY = 0.3;
/** Momentum ends below this speed (px/ms). */
export const MOMENTUM_STOP_VELOCITY = 0.03;
/** Speed kept per 16 ms frame while coasting (close to native list friction). */
export const MOMENTUM_FRICTION = 0.96;
/** Lift-off speed is measured over the last part of the drag only. */
export const VELOCITY_WINDOW_MS = 100;
/** A finger that rested this long before lifting does not fling (native lists behave the same way). */
export const RELEASE_REST_MS = 50;
/**
 * Full-screen apps (Codex, vim, less) get at most one wheel "notch" every ALT_WHEEL_INTERVAL_MS. Each notch makes
 * the app repaint the whole screen on the tablet and send it back, so sending one per touch event (60+ a second)
 * made scrolling Codex lag. A notch covers ALT_WHEEL_LINES lines for a slow drag and grows with the backlog up to
 * ALT_WHEEL_MAX_LINES, so a fast flick still keeps up with the finger.
 */
export const ALT_WHEEL_LINES = 3;
export const ALT_WHEEL_MAX_LINES = 12;
export const ALT_WHEEL_INTERVAL_MS = 33;

export type ScrollTarget = {
	/** Scrollback lines in the normal buffer; negative is older output. */
	scrollLines: (lines: number) => void;
	/** One wheel notch of `lines` lines to the full-screen app; negative is older output. */
	wheel: (lines: number) => void;
	isAlternate: () => boolean;
	onScrolled: () => void;
};

export type FrameScheduler = {
	request: (callback: () => void) => number;
	cancel: (id: number) => void;
	now: () => number;
};

const browserFrames: FrameScheduler = {
	request: (callback) => window.requestAnimationFrame(() => callback()),
	cancel: (id) => window.cancelAnimationFrame(id),
	now: () => performance.now(),
};

export type TouchScroller = {
	/** A new drag started (stops any momentum); `rowHeight` is measured once per gesture. */
	begin: (rowHeight: number) => void;
	/** Finger moved by `deltaPx` (previous y − current y) at `time` (ms, same clock as `now`). */
	move: (deltaPx: number, time: number) => void;
	/** Finger lifted at `time` after a drag: coast with momentum, unless the finger rested or reduced motion is on. */
	release: (time: number) => void;
	/** True while momentum is still scrolling (a tap now only stops it). */
	coasting: () => boolean;
	/** Stops scrolling at once (touch cancelled, new touch, unmount). */
	stop: () => void;
};

/**
 * Turns touch drags into terminal scrolling that feels native: movement is applied once per animation frame (not
 * once per touch event), a fling keeps coasting with friction, and full-screen apps get throttled wheel notches.
 */
export const createTouchScroller = (
	target: ScrollTarget,
	options: { reducedMotion: () => boolean; frames?: FrameScheduler },
): TouchScroller => {
	const frames = options.frames ?? browserFrames;
	let row = 16;
	let carry = 0;
	let pendingPx = 0;
	let velocity = 0;
	let frame = 0;
	let lastFrameAt = 0;
	let altLines = 0;
	let lastWheelAt = Number.NEGATIVE_INFINITY;
	let samples: Array<{ time: number; delta: number }> = [];

	const sendWheel = (force: boolean): void => {
		const now = frames.now();
		if (!altLines || now - lastWheelAt < ALT_WHEEL_INTERVAL_MS) return;
		if (!force && Math.abs(altLines) < ALT_WHEEL_LINES) return;
		const lines = Math.sign(altLines) * Math.min(Math.abs(altLines), ALT_WHEEL_MAX_LINES);
		target.wheel(lines);
		altLines -= lines;
		lastWheelAt = now;
	};

	const apply = (px: number): void => {
		const step = touchScrollStep(px, carry, row);
		carry = step.remaining;
		if (!step.lines) return;
		if (target.isAlternate()) altLines += step.lines;
		else target.scrollLines(step.lines);
		target.onScrolled();
	};

	const schedule = (): void => {
		if (!frame) frame = frames.request(tick);
	};

	const tick = (): void => {
		frame = 0;
		const now = frames.now();
		if (pendingPx) {
			apply(pendingPx);
			pendingPx = 0;
		} else if (velocity) {
			const elapsed = Math.min(64, Math.max(1, now - lastFrameAt));
			apply(velocity * elapsed);
			velocity *= MOMENTUM_FRICTION ** (elapsed / 16);
			if (Math.abs(velocity) < MOMENTUM_STOP_VELOCITY) velocity = 0;
		}
		lastFrameAt = now;
		if (target.isAlternate()) sendWheel(!velocity && !pendingPx);
		else altLines = 0;
		if (velocity || pendingPx || altLines) schedule();
	};

	const stop = (): void => {
		if (frame) frames.cancel(frame);
		frame = 0;
		velocity = 0;
		pendingPx = 0;
		altLines = 0;
		samples = [];
	};

	return {
		begin: (rowHeight) => {
			stop();
			carry = 0;
			row = rowHeight > 0 ? rowHeight : row;
		},
		move: (deltaPx, time) => {
			pendingPx += deltaPx;
			samples.push({ time, delta: deltaPx });
			while (samples.length && time - samples[0].time > VELOCITY_WINDOW_MS) samples.shift();
			schedule();
		},
		release: (time) => {
			const last = samples[samples.length - 1];
			const rested = !last || time - last.time > RELEASE_REST_MS;
			samples = samples.filter((sample) => time - sample.time <= VELOCITY_WINDOW_MS);
			const span = samples.length > 1 ? samples[samples.length - 1].time - samples[0].time : 0;
			const travelled = samples.slice(1).reduce((sum, sample) => sum + sample.delta, 0);
			const speed = !rested && span > 0 ? travelled / span : 0;
			samples = [];
			velocity = !options.reducedMotion() && Math.abs(speed) >= MOMENTUM_MIN_VELOCITY ? speed : 0;
			lastFrameAt = frames.now();
			schedule();
		},
		stop,
		coasting: () => velocity !== 0,
	};
};
