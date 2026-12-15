/** Output above this size is written at once instead of waiting for the next frame (bounds memory). */
export const MAX_BATCH_BYTES = 256 * 1024;

export type BatchFrames = {
	request: (callback: () => void) => number;
	cancel: (id: number) => void;
};

/** Animation frames while visible; a short timer while hidden, where browsers pause animation frames. */
const browserFrames: BatchFrames = {
	request: (callback) =>
		document.visibilityState === 'hidden' ? -window.setTimeout(callback, 16) : window.requestAnimationFrame(() => callback()),
	cancel: (id) => (id < 0 ? window.clearTimeout(-id) : window.cancelAnimationFrame(id)),
};

export type OutputBatcher = {
	/** Output bytes and the stream sequence at their end. */
	push: (data: Uint8Array, sequence: number) => void;
	/** Drops output not yet written (the screen is being reset); its pending acknowledgement is cancelled too. */
	clear: () => void;
};

/**
 * Writes everything that arrived during one animation frame to the terminal in a single call (a busy program can
 * send hundreds of small frames a second), then acknowledges the last sequence once the terminal has processed it.
 */
export const createOutputBatcher = (
	write: (data: Uint8Array, done: () => void) => void,
	acknowledge: (sequence: number) => void,
	frames: BatchFrames = browserFrames,
): OutputBatcher => {
	let chunks: Uint8Array[] = [];
	let size = 0;
	let sequence = 0;
	let frame = 0;
	let epoch = 0;

	const flush = (): void => {
		if (frame) frames.cancel(frame);
		frame = 0;
		if (!chunks.length) return;
		let data = chunks[0];
		if (chunks.length > 1) {
			data = new Uint8Array(size);
			let offset = 0;
			for (const chunk of chunks) {
				data.set(chunk, offset);
				offset += chunk.length;
			}
		}
		const written = sequence;
		const current = epoch;
		chunks = [];
		size = 0;
		write(data, () => {
			if (current === epoch) acknowledge(written);
		});
	};

	return {
		push: (data, end) => {
			chunks.push(data);
			size += data.length;
			sequence = end;
			if (size >= MAX_BATCH_BYTES) flush();
			else if (!frame) frame = frames.request(flush);
		},
		clear: () => {
			epoch++;
			if (frame) frames.cancel(frame);
			frame = 0;
			chunks = [];
			size = 0;
		},
	};
};
