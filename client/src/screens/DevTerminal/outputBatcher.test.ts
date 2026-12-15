import { describe, expect, it, vi } from 'vitest';
import { createOutputBatcher, MAX_BATCH_BYTES, type BatchFrames } from './outputBatcher';

const makeFrames = () => {
	let queued: (() => void) | null = null;
	const frames: BatchFrames = {
		request: (callback) => {
			queued = callback;
			return 1;
		},
		cancel: () => {
			queued = null;
		},
	};
	return {
		frames,
		run: () => {
			const callback = queued;
			queued = null;
			callback?.();
		},
	};
};

const bytes = (text: string) => new TextEncoder().encode(text);
const text = (data: Uint8Array) => new TextDecoder().decode(data);

describe('createOutputBatcher', () => {
	it('writes everything from one frame in a single call, in order, then acknowledges the last sequence', () => {
		const clock = makeFrames();
		const done: Array<() => void> = [];
		const write = vi.fn((_data: Uint8Array, callback: () => void) => done.push(callback));
		const acknowledge = vi.fn();
		const batcher = createOutputBatcher(write, acknowledge, clock.frames);
		batcher.push(bytes('ab'), 2);
		batcher.push(bytes('c'), 3);
		batcher.push(bytes('é'), 5);
		expect(write).not.toHaveBeenCalled();
		clock.run();
		expect(write).toHaveBeenCalledTimes(1);
		expect(text(write.mock.calls[0][0])).toBe('abcé');
		expect(acknowledge).not.toHaveBeenCalled(); // only once the terminal has processed it
		done[0]();
		expect(acknowledge).toHaveBeenCalledWith(5);
	});

	it('writes a single frame without copying it', () => {
		const clock = makeFrames();
		const write = vi.fn();
		const batcher = createOutputBatcher(write, vi.fn(), clock.frames);
		const chunk = bytes('only');
		batcher.push(chunk, 4);
		clock.run();
		expect(write.mock.calls[0][0]).toBe(chunk);
	});

	it('writes at once when a batch grows too large', () => {
		const clock = makeFrames();
		const write = vi.fn();
		const batcher = createOutputBatcher(write, vi.fn(), clock.frames);
		batcher.push(new Uint8Array(MAX_BATCH_BYTES), MAX_BATCH_BYTES);
		expect(write).toHaveBeenCalledTimes(1);
		clock.run();
		expect(write).toHaveBeenCalledTimes(1);
	});

	it('clear drops output not yet written and cancels acknowledgements of earlier writes', () => {
		const clock = makeFrames();
		const done: Array<() => void> = [];
		const write = vi.fn((_data: Uint8Array, callback: () => void) => done.push(callback));
		const acknowledge = vi.fn();
		const batcher = createOutputBatcher(write, acknowledge, clock.frames);
		batcher.push(bytes('old'), 3);
		clock.run();
		batcher.push(bytes('stale'), 8);
		batcher.clear();
		clock.run();
		done[0](); // the write before the reset finishes after it
		expect(write).toHaveBeenCalledTimes(1);
		expect(acknowledge).not.toHaveBeenCalled();
		batcher.push(bytes('new'), 11);
		clock.run();
		done[1]();
		expect(text(write.mock.calls[1][0])).toBe('new');
		expect(acknowledge).toHaveBeenCalledWith(11);
	});
});
