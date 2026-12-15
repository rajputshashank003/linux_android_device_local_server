import { describe, expect, it, vi } from 'vitest';
import {
	ALT_WHEEL_INTERVAL_MS,
	ALT_WHEEL_LINES,
	ALT_WHEEL_MAX_LINES,
	RELEASE_REST_MS,
	createTouchScroller,
	MOMENTUM_MIN_VELOCITY,
	type FrameScheduler,
} from './touchScroller';

/** A manual animation-frame clock: `frame(ms)` advances time and runs the queued callback. */
const makeFrames = () => {
	let now = 0;
	let queued: (() => void) | null = null;
	let ids = 0;
	const frames: FrameScheduler = {
		request: (callback) => {
			queued = callback;
			return ++ids;
		},
		cancel: () => {
			queued = null;
		},
		now: () => now,
	};
	const frame = (ms = 16) => {
		now += ms;
		const run = queued;
		queued = null;
		run?.();
		return Boolean(run);
	};
	const runAll = (limit = 500) => {
		let count = 0;
		while (frame() && count++ < limit);
		return count;
	};
	return { frames, frame, runAll, time: () => now };
};

const makeTarget = (alternate = false) => ({
	scrollLines: vi.fn(),
	wheel: vi.fn(),
	isAlternate: vi.fn(() => alternate),
	onScrolled: vi.fn(),
});

const sum = (mock: ReturnType<typeof vi.fn>) => mock.mock.calls.reduce((total, [value]) => total + Number(value), 0);

describe('createTouchScroller', () => {
	it('applies all movement of one frame at once, keeping sub-line remainders', () => {
		const clock = makeFrames();
		const target = makeTarget();
		const scroller = createTouchScroller(target, { reducedMotion: () => false, frames: clock.frames });
		scroller.begin(20);
		scroller.move(-15, 0);
		scroller.move(-15, 5);
		scroller.move(-15, 10); // 45 px in one frame = 2 lines older, 5 px carried
		expect(target.scrollLines).not.toHaveBeenCalled();
		clock.frame();
		expect(target.scrollLines).toHaveBeenCalledTimes(1);
		expect(target.scrollLines).toHaveBeenCalledWith(-2);
		scroller.move(-15, 20); // 5 carried + 15 = 1 line
		clock.frame();
		expect(target.scrollLines).toHaveBeenLastCalledWith(-1);
	});

	it('keeps coasting after a fast fling and slows to a stop', () => {
		const clock = makeFrames();
		const target = makeTarget();
		const scroller = createTouchScroller(target, { reducedMotion: () => false, frames: clock.frames });
		scroller.begin(20);
		for (let index = 0; index < 6; index++) scroller.move(20, index * 10); // 2 px/ms toward newer output
		clock.frame();
		const dragged = sum(target.scrollLines);
		expect(scroller.coasting()).toBe(false);
		scroller.release(55);
		expect(scroller.coasting()).toBe(true);
		const frames = clock.runAll();
		expect(sum(target.scrollLines)).toBeGreaterThan(dragged + 10);
		expect(frames).toBeGreaterThan(5);
		expect(frames).toBeLessThan(500); // it stops on its own
	});

	it('does not coast after a slow drag, or when reduced motion is preferred', () => {
		const clock = makeFrames();
		const target = makeTarget();
		const slow = createTouchScroller(target, { reducedMotion: () => false, frames: clock.frames });
		slow.begin(20);
		slow.move(2, 0);
		slow.move(2, 100 / (MOMENTUM_MIN_VELOCITY * 10)); // well under the fling speed
		clock.frame();
		slow.release(100 / (MOMENTUM_MIN_VELOCITY * 10));
		expect(clock.runAll()).toBeLessThanOrEqual(1);
		const calm = makeTarget();
		const reduced = createTouchScroller(calm, { reducedMotion: () => true, frames: clock.frames });
		reduced.begin(20);
		for (let index = 0; index < 6; index++) reduced.move(40, clock.time() + index * 10);
		clock.frame();
		const before = sum(calm.scrollLines);
		reduced.release(clock.time() + 55);
		clock.runAll();
		expect(sum(calm.scrollLines)).toBe(before);
	});

	it('a new touch stops a fling at once', () => {
		const clock = makeFrames();
		const target = makeTarget();
		const scroller = createTouchScroller(target, { reducedMotion: () => false, frames: clock.frames });
		scroller.begin(20);
		for (let index = 0; index < 6; index++) scroller.move(30, index * 10);
		clock.frame();
		scroller.release(55);
		clock.frame();
		const before = target.scrollLines.mock.calls.length;
		scroller.begin(20);
		clock.runAll();
		expect(target.scrollLines.mock.calls.length).toBe(before);
	});

	it('sends full-screen apps throttled wheel notches instead of one event per finger move', () => {
		const clock = makeFrames();
		const target = makeTarget(true);
		const scroller = createTouchScroller(target, { reducedMotion: () => true, frames: clock.frames });
		scroller.begin(10);
		// 60 moves of 10 px (1 line each), one per 16 ms frame: 60 lines in about 1 s.
		for (let index = 0; index < 60; index++) {
			scroller.move(10, clock.time());
			clock.frame(16);
		}
		scroller.release(clock.time());
		clock.runAll();
		expect(target.scrollLines).not.toHaveBeenCalled();
		const notches = target.wheel.mock.calls.map(([lines]) => Number(lines));
		expect(notches.every((lines) => Math.abs(lines) <= ALT_WHEEL_MAX_LINES)).toBe(true);
		expect(notches.length).toBeLessThanOrEqual(Math.ceil((60 * 16) / ALT_WHEEL_INTERVAL_MS) + 1);
		expect(notches.length).toBeLessThan(60);
		expect(sum(target.wheel)).toBe(60); // no movement is lost
	});

	it('flushes a partial notch when the finger lifts without momentum', () => {
		const clock = makeFrames();
		const target = makeTarget(true);
		const scroller = createTouchScroller(target, { reducedMotion: () => true, frames: clock.frames });
		scroller.begin(10);
		scroller.move(-20, 0); // 2 lines older: less than one notch
		clock.frame();
		scroller.release(10);
		clock.runAll();
		expect(target.wheel).toHaveBeenCalledWith(-2);
	});

	it('does not fling when the finger rested before lifting (regression: content coasted after a pause)', () => {
		const clock = makeFrames();
		const target = makeTarget();
		const scroller = createTouchScroller(target, { reducedMotion: () => false, frames: clock.frames });
		scroller.begin(20);
		for (let index = 0; index < 6; index++) scroller.move(20, index * 10);
		clock.frame();
		const dragged = sum(target.scrollLines);
		scroller.release(50 + RELEASE_REST_MS + 400); // held still for about half a second, then lifted
		clock.runAll();
		expect(sum(target.scrollLines)).toBe(dragged);
		expect(scroller.coasting()).toBe(false);
	});

	it('makes notches bigger for a fast flick so full-screen apps keep up with the finger', () => {
		const clock = makeFrames();
		const target = makeTarget(true);
		const scroller = createTouchScroller(target, { reducedMotion: () => true, frames: clock.frames });
		scroller.begin(10);
		for (let index = 0; index < 20; index++) {
			scroller.move(100, clock.time()); // 10 lines per 16 ms frame
			clock.frame(16);
		}
		scroller.release(clock.time());
		clock.runAll();
		const notches = target.wheel.mock.calls.map(([lines]) => Number(lines));
		expect(Math.max(...notches)).toBeGreaterThan(ALT_WHEEL_LINES);
		expect(sum(target.wheel)).toBe(200);
		expect(notches.length).toBeLessThan(200 / ALT_WHEEL_LINES);
	});
});
