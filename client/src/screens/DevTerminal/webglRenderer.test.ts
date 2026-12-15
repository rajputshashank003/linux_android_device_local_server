import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createWebglRenderer as createRenderer, MAX_WEBGL_LOSSES, type WebglRenderer } from './webglRenderer';
import { hasHardwareWebgl2, loadWebglAddon } from './xtermAssets';

vi.mock('./xtermAssets', () => ({ hasHardwareWebgl2: vi.fn(() => true), loadWebglAddon: vi.fn(() => Promise.resolve(true)) }));

type FakeAddon = { lose: () => void; disposed: boolean; dispose: () => void; onContextLoss: (cb: () => void) => { dispose(): void } };

const addons: FakeAddon[] = [];
class FakeWebglAddon implements FakeAddon {
	disposed = false;
	private listener: (() => void) | null = null;
	constructor() {
		addons.push(this);
	}
	onContextLoss(cb: () => void) {
		this.listener = cb;
		return { dispose: () => (this.listener = null) };
	}
	lose() {
		this.listener?.();
	}
	dispose() {
		this.disposed = true;
	}
}

const created: WebglRenderer[] = [];
/** Every renderer is disposed after its test, so its visibility listener cannot react in a later test. */
const createWebglRenderer = (...args: Parameters<typeof createRenderer>) => {
	const renderer = createRenderer(...args);
	created.push(renderer);
	return renderer;
};
const makeTerm = () => ({ loadAddon: vi.fn() }) as unknown as XTermInstance & { loadAddon: ReturnType<typeof vi.fn> };
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const setVisibility = (state: 'visible' | 'hidden') => {
	Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
	document.dispatchEvent(new Event('visibilitychange'));
};

describe('createWebglRenderer', () => {
	beforeEach(() => {
		addons.length = 0;
		window.WebglAddon = { WebglAddon: FakeWebglAddon as unknown as new () => XTermWebglAddon };
		vi.mocked(hasHardwareWebgl2).mockReturnValue(true);
		vi.mocked(loadWebglAddon).mockResolvedValue(true);
		setVisibility('visible');
	});
	afterEach(() => {
		created.splice(0).forEach((renderer) => renderer.dispose());
		delete window.WebglAddon;
	});

	it('loads the GPU renderer when enabled and refits', async () => {
		const term = makeTerm();
		const onChange = vi.fn();
		const renderer = createWebglRenderer(term, { onChange });
		renderer.setEnabled(true);
		await flush();
		expect(term.loadAddon).toHaveBeenCalledTimes(1);
		expect(renderer.active).toBe(true);
		expect(onChange).toHaveBeenCalledTimes(1);
	});

	it('stays on the DOM renderer without hardware WebGL2 or when the script fails to load', async () => {
		vi.mocked(hasHardwareWebgl2).mockReturnValue(false);
		const term = makeTerm();
		createWebglRenderer(term, { onChange: vi.fn() }).setEnabled(true);
		await flush();
		vi.mocked(hasHardwareWebgl2).mockReturnValue(true);
		vi.mocked(loadWebglAddon).mockResolvedValue(false);
		createWebglRenderer(term, { onChange: vi.fn() }).setEnabled(true);
		await flush();
		expect(term.loadAddon).not.toHaveBeenCalled();
	});

	it('keeps the DOM renderer when the addon throws while starting', async () => {
		const term = makeTerm();
		term.loadAddon.mockImplementation(() => {
			throw new Error('no context');
		});
		const renderer = createWebglRenderer(term, { onChange: vi.fn() });
		renderer.setEnabled(true);
		await flush();
		expect(renderer.active).toBe(false);
	});

	it('falls back on context loss and retries once the page is visible again, up to the limit', async () => {
		const term = makeTerm();
		const renderer = createWebglRenderer(term, { onChange: vi.fn() });
		renderer.setEnabled(true);
		await flush();
		addons[0].lose();
		expect(addons[0].disposed).toBe(true);
		expect(renderer.active).toBe(false);
		setVisibility('hidden');
		setVisibility('visible');
		await flush();
		expect(renderer.active).toBe(true);
		for (let index = 1; index < MAX_WEBGL_LOSSES; index++) addons[index].lose();
		setVisibility('visible');
		await flush();
		expect(renderer.active).toBe(false);
		expect(term.loadAddon).toHaveBeenCalledTimes(MAX_WEBGL_LOSSES);
	});

	it('turning it off disposes the addon, and a load still in flight never attaches', async () => {
		const term = makeTerm();
		const renderer = createWebglRenderer(term, { onChange: vi.fn() });
		renderer.setEnabled(true);
		await flush();
		renderer.setEnabled(false);
		expect(addons[0].disposed).toBe(true);
		renderer.setEnabled(true);
		renderer.setEnabled(false); // before the async load resolves
		await flush();
		expect(renderer.active).toBe(false);
		expect(term.loadAddon).toHaveBeenCalledTimes(1);
	});

	it('does nothing after dispose', async () => {
		const term = makeTerm();
		const renderer = createWebglRenderer(term, { onChange: vi.fn() });
		renderer.dispose();
		renderer.setEnabled(true);
		await flush();
		expect(term.loadAddon).not.toHaveBeenCalled();
	});
});
