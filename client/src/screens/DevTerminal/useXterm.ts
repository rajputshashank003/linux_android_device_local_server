import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { TerminalSettings } from './helpers';
import { createResizeScheduler, type ResizeScheduler } from './resizeScheduler';
import { createTouchScroller } from './touchScroller';
import { TERMINAL_THEMES } from './themes';
import { createWebglRenderer, type WebglRenderer } from './webglRenderer';
import { loadXterm, type XTerm } from './xtermAssets';
import { ask_open_link } from './linkPrompt';
import { register_terminal_links } from './terminalLinks';

export type XtermHandlers = {
	onData: (data: string) => void;
	onResize: (cols: number, rows: number) => void;
	onCopy: () => void;
	/** `text` is the clipboard event's text, or null when the clipboard must be read (keyboard shortcut). */
	onPaste: (text: string | null) => void;
	onFontStep: (delta: number) => void;
};

export type XtermApi = {
	ready: boolean;
	error: string;
	scrolledUp: boolean;
	hasSelection: boolean;
	/** `done` runs once xterm has processed the data (used to acknowledge output to the server). */
	write: (data: Uint8Array | string, done?: () => void) => void;
	reset: () => void;
	clear: () => void;
	focus: () => void;
	scrollToBottom: () => void;
	getSelection: () => string;
	clearSelection: () => void;
	paste: (text: string) => void;
	fit: () => void;
};

const LONG_PRESS_MS = 480;
/** Upper bound for waiting on web fonts before the first fit (a wrong cell width would mis-size the PTY). */
const FONTS_TIMEOUT_MS = 1500;
/** How long after the renderer changes to fit and repaint once more (the GPU renderer measures cells late). */
const RENDERER_SETTLE_MS = 300;
/** At most this often, a paint re-checks that the grid still fits (cell size can change after load). */
const RENDER_FIT_INTERVAL_MS = 1000;

const terminalOptions = (settings: TerminalSettings): Record<string, unknown> => ({
	fontSize: settings.fontSize,
	fontFamily: settings.fontFamily,
	scrollback: settings.scrollback,
	cursorBlink: settings.cursorBlink,
	cursorStyle: settings.cursorStyle,
	theme: TERMINAL_THEMES[settings.theme].palette,
});

const fontsReady = (): Promise<unknown> => {
	const ready = typeof document !== 'undefined' ? document.fonts?.ready : undefined;
	if (!ready) return Promise.resolve();
	return Promise.race([ready, new Promise((resolve) => window.setTimeout(resolve, FONTS_TIMEOUT_MS))]);
};

/** A host inside a hidden pane, collapsed panel or display:none subtree has no box; never fit it. */
const hasSize = (host: HTMLElement | null): boolean => Boolean(host?.isConnected && host.clientWidth > 0 && host.clientHeight > 0);

/**
 * One xterm instance in `hostRef`. Sizing comes from the host's container (see resizeScheduler): fits are
 * coalesced per frame and skipped while hidden; the PTY hears about a new size only after it settles.
 */
const useXterm = (hostRef: RefObject<HTMLDivElement | null>, settings: TerminalSettings, handlers: XtermHandlers): XtermApi => {
	const [ready, setReady] = useState(false);
	const [error, setError] = useState('');
	const [scrolledUp, setScrolledUp] = useState(false);
	const [hasSelection, setHasSelection] = useState(false);
	const termRef = useRef<XTerm | null>(null);
	const handlersRef = useRef(handlers);
	const settingsRef = useRef(settings);
	const schedulerRef = useRef<ResizeScheduler | null>(null);
	const rendererRef = useRef<WebglRenderer | null>(null);
	handlersRef.current = handlers;
	settingsRef.current = settings;

	const updateScroll = useCallback(() => {
		const buffer = termRef.current?.buffer.active;
		if (!buffer) return;
		setScrolledUp(buffer.type !== 'alternate' && (buffer.viewportY ?? buffer.baseY) < buffer.baseY - 1);
	}, []);

	const fit = useCallback(() => schedulerRef.current?.fitNow(), []);
	const scheduleFit = useCallback(() => schedulerRef.current?.schedule(), []);

	useEffect(() => {
		let active = true;
		const disposers: Array<() => void> = [];
		const listen: Listen = (target, name, fn, options) => {
			if (!target) return;
			target.addEventListener(name, fn, options);
			disposers.push(() => target.removeEventListener(name, fn, options));
		};
		void (async () => {
			try {
				await loadXterm();
			} catch (cause) {
				if (active) setError(cause instanceof Error ? cause.message : 'The terminal renderer could not be loaded.');
				return;
			}
			const host = hostRef.current;
			if (!active || !host || !window.Terminal || !window.FitAddon) return;
			const term = new window.Terminal({
				...terminalOptions(settingsRef.current),
				allowProposedApi: false,
				convertEol: false,
				drawBoldTextInBrightColors: true,
				lineHeight: 1.2,
				scrollOnUserInput: true,
				macOptionIsMeta: true,
				rightClickSelectsWord: false,
			}) as XTerm;
			const fitAddon = new window.FitAddon.FitAddon();
			termRef.current = term;
			term.loadAddon(fitAddon);
			term.open(host);
			disposers.push(register_terminal_links(term as unknown as Parameters<typeof register_terminal_links>[0], { confirm: ask_open_link }));
			schedulerRef.current = createResizeScheduler({
				canFit: () => hasSize(hostRef.current),
				fit: () => {
					try {
						fitAddon.fit();
					} catch {
						return null; // host not laid out yet
					}
					updateScroll();
					return { cols: term.cols, rows: term.rows };
				},
				report: ({ cols, rows }) => handlersRef.current.onResize(cols, rows),
			});
			disposers.push(() => schedulerRef.current?.dispose());
			// GPU rendering (optional): a renderer change can change the cell size, so it refits.
			// The GPU renderer measures its cells itself, sometimes well after it attaches (fonts, a throttled page).
			// The grid must follow, or the shell keeps the old column count and output is drawn for the wrong width:
			// fit again shortly after the renderer changes, and re-check after painting at most once per
			// RENDER_FIT_INTERVAL_MS (a no-op when nothing changed).
			let settleTimer = 0;
			let lastRenderFit = 0;
			const renderer = createWebglRenderer(term, {
				onChange: () => {
					schedulerRef.current?.schedule();
					window.clearTimeout(settleTimer);
					settleTimer = window.setTimeout(() => {
						if (termRef.current !== term) return;
						schedulerRef.current?.schedule();
						term.refresh(0, term.rows - 1);
					}, RENDERER_SETTLE_MS);
				},
			});
			const renderFit = term.onRender(() => {
				const now = performance.now();
				if (now - lastRenderFit < RENDER_FIT_INTERVAL_MS) return;
				lastRenderFit = now;
				schedulerRef.current?.schedule();
			});
			disposers.push(() => {
				window.clearTimeout(settleTimer);
				renderFit.dispose();
			});
			rendererRef.current = renderer;
			disposers.push(() => {
				renderer.dispose();
				rendererRef.current = null;
			});
			const subscriptions = [
				term.onData((data) => {
					schedulerRef.current?.typed();
					handlersRef.current.onData(data);
				}),
				term.onScroll(() => updateScroll()),
				term.onWriteParsed?.(() => updateScroll()),
				term.onSelectionChange?.(() => setHasSelection(Boolean(term.hasSelection?.() ?? term.getSelection()))),
			];
			disposers.push(() => subscriptions.forEach((item) => item?.dispose()));
			term.attachCustomKeyEventHandler?.((event) => {
				if (event.type !== 'keydown') return true;
				const primary = event.ctrlKey || event.metaKey;
				const key = event.key.toLowerCase();
				if (primary && event.shiftKey && key === 'c') {
					event.preventDefault();
					handlersRef.current.onCopy();
					return false;
				}
				if (primary && event.shiftKey && key === 'v') {
					event.preventDefault(); // stop the browser's own paste so it is not pasted twice
					handlersRef.current.onPaste(null);
					return false;
				}
				if (primary && !event.altKey && ['=', '+', '-', '0'].includes(event.key)) {
					event.preventDefault(); // terminal zoom instead of page zoom
					handlersRef.current.onFontStep(event.key === '-' ? -1 : event.key === '0' ? 0 : 1);
					return false;
				}
				return true;
			});
			// Every paste (Ctrl/Cmd+V, context menu, mobile) goes through the same confirmation flow.
			listen(
				host,
				'paste',
				(event) => {
					const clipboard = (event as ClipboardEvent).clipboardData;
					event.preventDefault();
					event.stopPropagation();
					handlersRef.current.onPaste(clipboard?.getData('text/plain') ?? '');
				},
				{ capture: true },
			);
			// Right-click copies an existing selection, like Windows Terminal. A long-press already copied its line.
			const touch = { longPressAt: 0 };
			listen(host, 'contextmenu', (event) => {
				if (Date.now() - touch.longPressAt < 1500) {
					event.preventDefault();
					return;
				}
				if (!term.getSelection()) return;
				event.preventDefault();
				handlersRef.current.onCopy();
			});
			initTouch(host, term, { disposers, listen, updateScroll, setHasSelection, touch, onCopy: () => handlersRef.current.onCopy() });
			const observer = new ResizeObserver(scheduleFit);
			observer.observe(host);
			disposers.push(() => observer.disconnect());
			listen(window, 'resize', scheduleFit);
			listen(window, 'orientationchange', scheduleFit);
			listen(window.visualViewport, 'resize', scheduleFit);
			listen(window.visualViewport, 'scroll', scheduleFit);
			listen(document, 'fullscreenchange', scheduleFit);
			listen(document, 'visibilitychange', () => {
				if (document.visibilityState !== 'hidden') scheduleFit();
			});
			// Measure cells with the real font: fitting with a fallback font mis-sizes the grid for the PTY.
			await fontsReady();
			if (!active) return;
			schedulerRef.current?.fitNow(true);
			renderer.setEnabled(settingsRef.current.renderer === 'auto');
			setReady(true);
			term.focus();
		})();
		return () => {
			active = false;
			disposers.forEach((dispose) => dispose());
			termRef.current?.dispose();
			termRef.current = null;
			schedulerRef.current = null;
			setReady(false);
		};
		// Mount once: settings changes are applied by the effect below.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	useEffect(() => {
		const term = termRef.current;
		if (!term || !ready) return;
		Object.assign(term.options, terminalOptions(settings));
		rendererRef.current?.setEnabled(settings.renderer === 'auto');
		scheduleFit();
	}, [ready, settings, scheduleFit]);

	const write = useCallback((data: Uint8Array | string, done?: () => void) => termRef.current?.write(data, done), []);
	const reset = useCallback(() => {
		termRef.current?.reset();
		setScrolledUp(false);
	}, []);
	const clear = useCallback(() => {
		termRef.current?.clear();
		updateScroll();
	}, [updateScroll]);
	const focus = useCallback(() => termRef.current?.focus(), []);
	const scrollToBottom = useCallback(() => {
		termRef.current?.scrollToBottom();
		setScrolledUp(false);
	}, []);
	const getSelection = useCallback(() => termRef.current?.getSelection() ?? '', []);
	const clearSelection = useCallback(() => {
		termRef.current?.clearSelection?.();
		setHasSelection(false);
	}, []);
	// xterm's paste() applies bracketed-paste wrapping when the shell enabled it and emits through onData.
	const paste = useCallback((text: string) => {
		const term = termRef.current;
		if (!term) return;
		if (term.paste) term.paste(text);
		else handlersRef.current.onData(text);
	}, []);

	return { ready, error, scrolledUp, hasSelection, write, reset, clear, focus, scrollToBottom, getSelection, clearSelection, paste, fit };
};

type Listen = (
	target: EventTarget | undefined | null,
	name: string,
	fn: (event: Event) => void,
	options?: boolean | { capture?: boolean; passive?: boolean },
) => void;

/** One-finger vertical drag scrolls scrollback (or sends wheel events in full-screen apps); long-press copies a line. */
type TouchOptions = {
	disposers: Array<() => void>;
	listen: Listen;
	updateScroll: () => void;
	setHasSelection: (value: boolean) => void;
	touch: { longPressAt: number };
	onCopy: () => void;
};

const prefersReducedMotion = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

const initTouch = (host: HTMLElement, term: XTerm, options: TouchOptions): void => {
	const { disposers, listen, updateScroll, setHasSelection, touch: pressState, onCopy } = options;
	// `caught`: this touch only stopped a fling, so its tap must not focus the keyboard or click the program.
	let gesture: { x: number; y: number; lastY: number; moved: boolean; long: boolean; caught: boolean } | null = null;
	let pressTimer = 0;
	// Measured once per gesture (a layout read inside touchmove forced a reflow on every finger move).
	// `.xterm-screen` exists with both the DOM and the WebGL renderer.
	const rowHeight = () => {
		const screen = host.querySelector('.xterm-screen');
		const measured = screen && term.rows ? screen.getBoundingClientRect().height / term.rows : 0;
		return measured > 0 ? measured : Number(term.options.fontSize ?? 14) * 1.2;
	};
	let row = rowHeight();
	const scroller = createTouchScroller(
		{
			scrollLines: (lines) => term.scrollLines(lines),
			// Full-screen apps: xterm turns a wheel event into mouse-wheel reports (or arrow keys) for the app.
			wheel: (lines) =>
				host
					.querySelector('.xterm-viewport')
					?.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: lines * row, deltaMode: 0 })),
			isAlternate: () => term.buffer.active.type === 'alternate',
			onScrolled: updateScroll,
		},
		{ reducedMotion: prefersReducedMotion },
	);
	const end = () => {
		window.clearTimeout(pressTimer);
		gesture = null;
	};
	disposers.push(() => {
		end();
		scroller.stop();
	});
	listen(
		host,
		'touchstart',
		(event) => {
			end();
			const caught = scroller.coasting();
			scroller.stop(); // a new touch catches a fling, like native scrolling
			const touches = (event as TouchEvent).touches;
			if (touches.length !== 1) return;
			const touch = touches[0];
			row = rowHeight();
			scroller.begin(row);
			gesture = { x: touch.clientX, y: touch.clientY, lastY: touch.clientY, moved: false, long: false, caught };
			pressTimer = window.setTimeout(() => {
				if (!gesture || gesture.moved || !term.selectLines) return;
				gesture.long = true;
				const screen = host.querySelector('.xterm-screen')?.getBoundingClientRect();
				if (!screen) return;
				const line = (term.buffer.active.viewportY ?? 0) + Math.max(0, Math.min(term.rows - 1, Math.floor((gesture.y - screen.top) / row)));
				term.selectLines(line, line);
				setHasSelection(true);
				pressState.longPressAt = Date.now();
				navigator.vibrate?.(10);
				onCopy();
			}, LONG_PRESS_MS);
		},
		{ passive: true },
	);
	listen(
		host,
		'touchmove',
		(event) => {
			const touches = (event as TouchEvent).touches;
			if (!gesture || gesture.long || touches.length !== 1) return;
			const touch = touches[0];
			if (!gesture.moved && Math.abs(touch.clientY - gesture.y) < 9) return;
			// Horizontal swipes go to the browser; once a vertical scroll started it keeps the axis, so sideways drift
			// neither stalls it nor makes it jump later.
			if (!gesture.moved && Math.abs(touch.clientX - gesture.x) > Math.abs(touch.clientY - gesture.y) * 1.25) return;
			gesture.moved = true;
			window.clearTimeout(pressTimer);
			event.preventDefault();
			// Finger moving down reveals older output, like native scrolling. Applied once per frame by the scroller.
			scroller.move(gesture.lastY - touch.clientY, event.timeStamp);
			gesture.lastY = touch.clientY;
		},
		{ passive: false },
	);
	listen(
		host,
		'touchend',
		(event) => {
			if (gesture?.moved && !gesture.long) scroller.release(event.timeStamp);
			else if (gesture?.caught && !gesture.moved && event.cancelable) event.preventDefault();
			end();
		},
		{ passive: false },
	);
	listen(
		host,
		'touchcancel',
		() => {
			scroller.stop();
			end();
		},
		{ passive: true },
	);
};

export default useXterm;
