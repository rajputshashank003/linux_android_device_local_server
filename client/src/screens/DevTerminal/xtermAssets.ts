/** Loads the vendored xterm bundle once per page (scripts and stylesheet are never duplicated). */

export const XTERM_SCRIPTS = ['/assets/xterm/xterm.js', '/assets/xterm/addon-fit.js'] as const;
export const XTERM_STYLESHEET = '/assets/xterm/xterm.css';
/** Optional GPU renderer; the terminal works without it. */
export const WEBGL_SCRIPT = '/assets/xterm/addon-webgl.js';

/** Members of the vendored xterm 6 API used here beyond the shared global typing. */
export type XTerm = XTermInstance & {
	paste?(data: string): void;
	hasSelection?(): boolean;
	clearSelection?(): void;
	selectLines?(start: number, end: number): void;
	onSelectionChange?(callback: () => void): { dispose(): void };
	onWriteParsed?(callback: () => void): { dispose(): void };
	buffer: { active: { baseY: number; viewportY?: number; type?: string } };
};

let loading: Promise<void> | null = null;

const loadScript = (src: string): Promise<void> =>
	new Promise((resolve, reject) => {
		const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
		const fail = () => reject(new Error('The terminal renderer could not be loaded.'));
		if (existing) {
			if (existing.dataset.loaded === 'true') resolve();
			else {
				existing.addEventListener('load', () => resolve(), { once: true });
				existing.addEventListener('error', fail, { once: true });
			}
			return;
		}
		const script = document.createElement('script');
		script.src = src;
		script.async = false;
		script.onload = () => {
			script.dataset.loaded = 'true';
			resolve();
		};
		script.onerror = () => {
			script.remove();
			fail();
		};
		document.head.append(script);
	});

export const ensureStylesheet = (): void => {
	if (document.querySelector(`link[href="${XTERM_STYLESHEET}"]`)) return;
	const link = document.createElement('link');
	link.rel = 'stylesheet';
	link.href = XTERM_STYLESHEET;
	document.head.append(link);
};

export const loadXterm = (): Promise<void> => {
	ensureStylesheet();
	if (window.Terminal && window.FitAddon) return Promise.resolve();
	if (!loading) {
		loading = (async () => {
			for (const src of XTERM_SCRIPTS) await loadScript(src);
			if (!window.Terminal || !window.FitAddon) throw new Error('The terminal renderer is unavailable.');
		})().catch((error: unknown) => {
			loading = null; // allow a retry after a failed load
			throw error;
		});
	}
	return loading;
};

let webglLoading: Promise<boolean> | null = null;

/** Loads the optional WebGL renderer once. Resolves false (never rejects) when it cannot be loaded. */
export const loadWebglAddon = (): Promise<boolean> => {
	if (window.WebglAddon) return Promise.resolve(true);
	if (!webglLoading) {
		webglLoading = loadScript(WEBGL_SCRIPT).then(
			() => Boolean(window.WebglAddon),
			() => {
				webglLoading = null; // a later page visit may retry
				return false;
			},
		);
	}
	return webglLoading;
};

/**
 * True when the browser offers hardware-accelerated WebGL2. A software-emulated context (no GPU, blocklisted
 * driver) is slower than the DOM renderer and has been buggy in Chrome, so it counts as unsupported.
 */
export const hasHardwareWebgl2 = (): boolean => {
	if (typeof WebGL2RenderingContext === 'undefined') return false; // no WebGL2 at all (old browsers, jsdom)
	try {
		const canvas = document.createElement('canvas');
		const context = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: true });
		if (!context) return false;
		context.getExtension('WEBGL_lose_context')?.loseContext(); // release the probe context at once
		return true;
	} catch {
		return false;
	}
};
