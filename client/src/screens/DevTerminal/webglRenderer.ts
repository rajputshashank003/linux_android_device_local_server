import { hasHardwareWebgl2, loadWebglAddon } from './xtermAssets';

/**
 * GPU contexts lost before a pane stays on xterm's DOM renderer until the page reloads. Android drops WebGL
 * contexts under memory pressure or in the background; retrying forever could leave a flickering or blank pane.
 */
export const MAX_WEBGL_LOSSES = 2;

export type WebglRenderer = {
	/** Turns GPU rendering on (when the device supports it) or off; off always means xterm's DOM renderer. */
	setEnabled: (enabled: boolean) => void;
	dispose: () => void;
	readonly active: boolean;
};

type Options = {
	/** The renderer changed (cell size may differ): refit the terminal. */
	onChange: () => void;
};

/**
 * Owns the optional WebGL addon for one xterm. It never breaks the terminal: if the script, hardware WebGL2 or
 * the addon itself is unavailable, xterm keeps its DOM renderer. On a context loss the addon is disposed (xterm
 * falls back on its own) and one retry is made the next time the page becomes visible.
 */
export const createWebglRenderer = (term: XTermInstance, options: Options): WebglRenderer => {
	let addon: XTermWebglAddon | null = null;
	let lossListener: { dispose(): void } | null = null;
	let wanted = false;
	let losses = 0;
	let disposed = false;
	let generation = 0;

	const detach = (notify: boolean) => {
		if (!addon) return;
		lossListener?.dispose();
		lossListener = null;
		try {
			addon.dispose();
		} catch {
			/* already disposed with the terminal */
		}
		addon = null;
		if (notify) options.onChange();
	};

	const attach = async () => {
		const current = ++generation;
		if (addon || !wanted || disposed || losses >= MAX_WEBGL_LOSSES || !hasHardwareWebgl2()) return;
		const loaded = await loadWebglAddon();
		if (current !== generation || !loaded || !wanted || disposed || addon || !window.WebglAddon) return;
		try {
			const next = new window.WebglAddon.WebglAddon();
			term.loadAddon(next);
			addon = next;
			lossListener = next.onContextLoss(() => {
				losses++;
				detach(true);
			});
			options.onChange();
		} catch {
			/* WebGL could not start: the DOM renderer stays */
		}
	};

	const onVisibility = () => {
		if (document.visibilityState === 'visible' && wanted && !addon) void attach();
	};
	document.addEventListener('visibilitychange', onVisibility);

	return {
		setEnabled: (enabled) => {
			wanted = enabled;
			if (enabled) void attach();
			else {
				generation++; // a load still in flight must not attach after this
				detach(true);
			}
		},
		dispose: () => {
			disposed = true;
			generation++;
			document.removeEventListener('visibilitychange', onVisibility);
			detach(false);
		},
		get active() {
			return Boolean(addon);
		},
	};
};
