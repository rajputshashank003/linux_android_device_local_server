import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { touchScrollStep, type TerminalSettings } from './helpers';
import { createResizeScheduler, type ResizeScheduler } from './resizeScheduler';
import { TERMINAL_THEMES } from './themes';
import { loadXterm, type XTerm } from './xtermAssets';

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
	write: (data: Uint8Array | string) => void;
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
			const subscriptions = [
				term.onData((data) => handlersRef.current.onData(data)),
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
		scheduleFit();
	}, [ready, settings, scheduleFit]);

	const write = useCallback((data: Uint8Array | string) => termRef.current?.write(data), []);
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

const initTouch = (host: HTMLElement, term: XTerm, options: TouchOptions): void => {
	const { disposers, listen, updateScroll, setHasSelection, touch: pressState, onCopy } = options;
	let gesture: { x: number; y: number; lastY: number; carry: number; moved: boolean; long: boolean } | null = null;
	let pressTimer = 0;
	const rowHeight = () => {
		const rows = host.querySelector('.xterm-rows');
		const measured = rows && term.rows ? rows.getBoundingClientRect().height / term.rows : 0;
		return measured > 0 ? measured : Number(term.options.fontSize ?? 14) * 1.2;
	};
	const end = () => {
		window.clearTimeout(pressTimer);
		gesture = null;
	};
	disposers.push(end);
	listen(
		host,
		'touchstart',
		(event) => {
			end();
			const touches = (event as TouchEvent).touches;
			if (touches.length !== 1) return;
			const touch = touches[0];
			gesture = { x: touch.clientX, y: touch.clientY, lastY: touch.clientY, carry: 0, moved: false, long: false };
			pressTimer = window.setTimeout(() => {
				if (!gesture || gesture.moved || !term.selectLines) return;
				gesture.long = true;
				const screen = host.querySelector('.xterm-screen')?.getBoundingClientRect();
				if (!screen) return;
				const row = Math.floor((gesture.y - screen.top) / rowHeight());
				const line = (term.buffer.active.viewportY ?? 0) + Math.max(0, Math.min(term.rows - 1, row));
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
			if (Math.abs(touch.clientX - gesture.x) > Math.abs(touch.clientY - gesture.y) * 1.25) return;
			gesture.moved = true;
			window.clearTimeout(pressTimer);
			event.preventDefault();
			const row = rowHeight();
			// Finger moving down reveals older output, like native scrolling.
			const step = touchScrollStep(gesture.lastY - touch.clientY, gesture.carry, row);
			gesture.lastY = touch.clientY;
			gesture.carry = step.remaining;
			if (!step.lines) return;
			if (term.buffer.active.type === 'alternate') {
				host
					.querySelector('.xterm-viewport')
					?.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: step.lines * row, deltaMode: 0 }));
			} else term.scrollLines(step.lines);
			updateScroll();
		},
		{ passive: false },
	);
	listen(host, 'touchend', end, { passive: true });
	listen(host, 'touchcancel', end, { passive: true });
};

export default useXterm;
