import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	createResizeScheduler,
	MAX_TYPING_HOLD_MS,
	RESIZE_MAX_WAIT_MS,
	RESIZE_SETTLE_MS,
	TYPING_HOLD_MS,
	type GridSize,
} from './resizeScheduler';

const setup = (initial: GridSize = { cols: 80, rows: 24 }) => {
	const frames: Array<() => void> = [];
	const state = { visible: true, size: initial };
	const fit = vi.fn(() => state.size);
	const report = vi.fn();
	const scheduler = createResizeScheduler({
		canFit: () => state.visible,
		fit,
		report,
		requestFrame: (callback) => frames.push(callback),
		cancelFrame: () => undefined,
		now: () => Date.now(),
	});
	const runFrames = () => frames.splice(0).forEach((frame) => frame());
	return { scheduler, state, fit, report, frames, runFrames };
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('createResizeScheduler', () => {
	it('fits at most once per animation frame', () => {
		const { scheduler, fit, frames, runFrames } = setup();
		scheduler.schedule();
		scheduler.schedule();
		scheduler.schedule();
		expect(frames).toHaveLength(1);
		runFrames();
		expect(fit).toHaveBeenCalledTimes(1);
	});

	it('never fits a hidden or zero-size host (FitAddon would clamp the PTY to 2x1)', () => {
		const { scheduler, state, fit, report, runFrames } = setup();
		state.visible = false;
		scheduler.schedule();
		runFrames();
		scheduler.fitNow(true);
		vi.advanceTimersByTime(RESIZE_SETTLE_MS * 2);
		expect(fit).not.toHaveBeenCalled();
		expect(report).not.toHaveBeenCalled();
	});

	it('reports a short resize only after it settles, once, with the final size', () => {
		const { scheduler, state, report, runFrames } = setup();
		scheduler.fitNow(true);
		expect(report).toHaveBeenLastCalledWith({ cols: 80, rows: 24 });
		for (const cols of [90, 100, 110, 120]) {
			state.size = { cols, rows: 24 };
			scheduler.schedule();
			runFrames();
			vi.advanceTimersByTime(50); // 200 ms in all: shorter than the max wait
		}
		expect(report).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(RESIZE_SETTLE_MS);
		expect(report).toHaveBeenCalledTimes(2);
		expect(report).toHaveBeenLastCalledWith({ cols: 120, rows: 24 });
	});

	it('regression: a long divider drag reports about every max-wait, not only when the finger lifts', () => {
		const { scheduler, state, report, runFrames } = setup();
		scheduler.fitNow(true);
		report.mockClear();
		// 1 s of continuous drag, a new width every 16 ms frame: the settle timer alone would never fire.
		for (let step = 1; step <= 60; step += 1) {
			state.size = { cols: 80 + step, rows: 24 };
			scheduler.schedule();
			runFrames();
			vi.advanceTimersByTime(16);
		}
		const during = report.mock.calls.length;
		expect(during).toBeGreaterThanOrEqual(3); // ~960 ms / 250 ms
		expect(during).toBeLessThanOrEqual(5); // never per frame
		vi.advanceTimersByTime(RESIZE_SETTLE_MS);
		expect(report).toHaveBeenLastCalledWith({ cols: 140, rows: 24 });
		expect(RESIZE_MAX_WAIT_MS).toBeGreaterThan(RESIZE_SETTLE_MS);
	});

	it('sends nothing when the grid ends where the PTY already is', () => {
		const { scheduler, state, report, runFrames } = setup();
		scheduler.fitNow(true);
		state.size = { cols: 100, rows: 30 };
		scheduler.schedule();
		runFrames();
		state.size = { cols: 80, rows: 24 };
		scheduler.schedule();
		runFrames();
		vi.advanceTimersByTime(RESIZE_SETTLE_MS * 2);
		expect(report).toHaveBeenCalledTimes(1);
	});

	it('stops after dispose', () => {
		const { scheduler, state, report, fit, runFrames } = setup();
		scheduler.fitNow(true);
		state.size = { cols: 100, rows: 30 };
		scheduler.schedule();
		runFrames();
		scheduler.dispose();
		vi.advanceTimersByTime(RESIZE_SETTLE_MS * 2);
		scheduler.schedule();
		runFrames();
		expect(report).toHaveBeenCalledTimes(1);
		expect(fit).toHaveBeenCalledTimes(2);
	});
});

describe('height changes while typing (phone keyboard suggestion strip)', () => {
	const settle = (helpers: ReturnType<typeof setup>, size: GridSize) => {
		helpers.state.size = size;
		helpers.scheduler.schedule();
		helpers.runFrames();
	};
	const started = (initial: GridSize = { cols: 80, rows: 24 }) => {
		const helpers = setup(initial);
		helpers.scheduler.fitNow(true);
		helpers.report.mockClear();
		return helpers;
	};

	it('holds growth of a row or two until typing pauses, then sends the final size once', () => {
		const helpers = started();
		helpers.scheduler.typed();
		settle(helpers, { cols: 80, rows: 25 });
		vi.advanceTimersByTime(RESIZE_SETTLE_MS);
		expect(helpers.report).not.toHaveBeenCalled();
		vi.advanceTimersByTime(300);
		helpers.scheduler.typed(); // still typing: keep holding
		settle(helpers, { cols: 80, rows: 26 });
		vi.advanceTimersByTime(TYPING_HOLD_MS - 1);
		expect(helpers.report).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(helpers.report).toHaveBeenCalledTimes(1);
		expect(helpers.report).toHaveBeenCalledWith({ cols: 80, rows: 26 });
	});

	it('never holds a shrink (the program would draw its input line below the visible rows)', () => {
		const helpers = started();
		helpers.scheduler.typed();
		settle(helpers, { cols: 80, rows: 23 });
		vi.advanceTimersByTime(RESIZE_SETTLE_MS);
		expect(helpers.report).toHaveBeenCalledWith({ cols: 80, rows: 23 });
	});

	it('sends a held change after the cap even if typing never pauses', () => {
		const helpers = started();
		helpers.scheduler.typed();
		settle(helpers, { cols: 80, rows: 25 });
		for (let elapsed = 0; elapsed < MAX_TYPING_HOLD_MS + RESIZE_SETTLE_MS; elapsed += 100) {
			helpers.scheduler.typed();
			vi.advanceTimersByTime(100);
		}
		expect(helpers.report).toHaveBeenCalledWith({ cols: 80, rows: 25 });
	});

	it('sends width changes and large height changes (keyboard opening, rotation) without waiting', () => {
		const helpers = started();
		helpers.scheduler.typed();
		settle(helpers, { cols: 60, rows: 24 });
		vi.advanceTimersByTime(RESIZE_SETTLE_MS);
		expect(helpers.report).toHaveBeenLastCalledWith({ cols: 60, rows: 24 });
		helpers.scheduler.typed();
		settle(helpers, { cols: 60, rows: 30 });
		vi.advanceTimersByTime(RESIZE_SETTLE_MS);
		expect(helpers.report).toHaveBeenLastCalledWith({ cols: 60, rows: 30 });
	});

	it('sends small growth normally when the user is not typing', () => {
		const helpers = started();
		settle(helpers, { cols: 80, rows: 25 });
		vi.advanceTimersByTime(RESIZE_SETTLE_MS);
		expect(helpers.report).toHaveBeenCalledWith({ cols: 80, rows: 25 });
	});

	it('drops a held change when the size returns to what the shell already has', () => {
		const helpers = started();
		helpers.scheduler.typed();
		settle(helpers, { cols: 80, rows: 25 });
		settle(helpers, { cols: 80, rows: 24 });
		vi.advanceTimersByTime(TYPING_HOLD_MS * 2);
		expect(helpers.report).not.toHaveBeenCalled();
	});
});
