import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useDialog } from '../../components/Dialog/DialogContext';
import { useIsEmbedded } from '../../components/ToolPanel/embedded';
import { readStorage, writeStorage } from '../../utils/storage';
import { extraKeySequences, extraShortcutSequences, showExtraKeys, type ExtraKey } from './helpers';
import useSessions, { type PaneId } from './useSessions';
import useTerminalSettings from './useTerminalSettings';

export type Modifiers = { ctrl: boolean; alt: boolean };
export const NO_MODIFIERS: Modifiers = { ctrl: false, alt: false };

/** What a mounted pane gives the page, so page-level controls (extra keys) act on the active pane. */
export type PaneHandle = { send: (data: string, consumeModifiers?: boolean) => void; focus: () => void };

export const SPLIT_STORAGE_KEY = 'myforever-dev-split';
export const SPLIT_RATIO_KEY = 'myforever-dev-split-ratio';
/** Below this width the panes do not fit side by side: one pane shows at a time with a pane switcher. */
export const NARROW_QUERY = '(max-width: 760px)';
/** Narrowest useful terminal pane (about 30 columns at the default font size). */
export const MIN_PANE_PX = 280;

const detectTouch = (): boolean =>
	(typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) || navigator.maxTouchPoints > 0;

const useMediaQuery = (query: string): boolean => {
	const [matches, setMatches] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia(query).matches);
	useEffect(() => {
		if (typeof window.matchMedia !== 'function') return undefined;
		const list = window.matchMedia(query);
		const update = () => setMatches(list.matches);
		update();
		list.addEventListener?.('change', update);
		return () => list.removeEventListener?.('change', update);
	}, [query]);
	return matches;
};

/**
 * Publishes the visual viewport height and the page's offset (`--term-vh`, `--term-top`) on the page element, so
 * the terminal area ends above the soft keyboard. Panes size from the page (flex), never from the viewport.
 */
const useTerminalViewport = (pageRef: RefObject<HTMLElement | null>): void => {
	useEffect(() => {
		let frame = 0;
		const publish = () => {
			frame = 0;
			const page = pageRef.current;
			if (!page) return;
			const height = window.visualViewport?.height ?? window.innerHeight;
			if (Number.isFinite(height) && height > 0) page.style.setProperty('--term-vh', `${Math.floor(height)}px`);
			const top = page.getBoundingClientRect().top + window.scrollY;
			if (Number.isFinite(top)) page.style.setProperty('--term-top', `${Math.max(0, Math.round(top))}px`);
		};
		const schedule = () => {
			if (!frame) frame = window.requestAnimationFrame(publish);
		};
		publish();
		const targets: Array<[EventTarget | undefined, string]> = [
			[window, 'resize'],
			[window, 'orientationchange'],
			[window.visualViewport ?? undefined, 'resize'],
			[window.visualViewport ?? undefined, 'scroll'],
			[document, 'fullscreenchange'],
		];
		targets.forEach(([target, name]) => target?.addEventListener(name, schedule));
		return () => {
			window.cancelAnimationFrame(frame);
			targets.forEach(([target, name]) => target?.removeEventListener(name, schedule));
		};
	}, [pageRef]);
};

/** Page-wide terminal state: split layout, the active pane, shared settings and sessions, sticky modifiers. */
const useTerminalPage = () => {
	const { confirm } = useDialog();
	const [splitWanted, setSplit] = useState(() => readStorage(SPLIT_STORAGE_KEY, '') === '1');
	// Inside the tool side panel there is no room for two panes: always one, and the saved choice is left alone.
	const canSplit = !useIsEmbedded();
	const split = splitWanted && canSplit;
	const [activePane, setActivePane] = useState<PaneId>('primary');
	const [settingsOpen, setSettingsOpen] = useState(false);
	const [modifiers, setModifiers] = useState<Modifiers>(NO_MODIFIERS);
	const pageRef = useRef<HTMLDivElement>(null);
	const modifiersRef = useRef(modifiers);
	const handlesRef = useRef<Partial<Record<PaneId, PaneHandle>>>({});
	const activeRef = useRef(activePane);
	modifiersRef.current = modifiers;
	activeRef.current = activePane;
	const narrow = useMediaQuery(NARROW_QUERY);
	const isTouch = useMemo(detectTouch, []);
	const openPanes = useMemo<readonly PaneId[]>(() => (split ? ['primary', 'secondary'] : ['primary']), [split]);
	const settingsApi = useTerminalSettings();
	const sessions = useSessions({ confirm, panes: openPanes });
	useTerminalViewport(pageRef);

	const setSticky = useCallback((next: Modifiers) => {
		modifiersRef.current = next;
		setModifiers(next);
	}, []);

	const focusPane = useCallback((pane: PaneId) => {
		activeRef.current = pane;
		setActivePane(pane);
		// On narrow screens the pane only becomes visible after this render; focus it on the next frame.
		window.requestAnimationFrame(() => handlesRef.current[pane]?.focus());
	}, []);

	const setSplitOpen = useCallback(
		(open: boolean) => {
			setSplit(open);
			writeStorage(SPLIT_STORAGE_KEY, open ? '1' : '0');
			// The new pane takes focus when it mounts (its xterm focuses itself); closing returns to the first pane.
			setActivePane(open ? 'secondary' : 'primary');
			if (!open) window.requestAnimationFrame(() => handlesRef.current.primary?.focus());
		},
		[setSplit],
	);
	const toggleSplit = useCallback(() => setSplitOpen(!split), [setSplitOpen, split]);

	const registerPane = useCallback((pane: PaneId, handle: PaneHandle) => {
		handlesRef.current[pane] = handle;
		return () => {
			if (handlesRef.current[pane] === handle) delete handlesRef.current[pane];
		};
	}, []);

	/** Extra keys go to the active pane; CTRL/ALT are sticky page-wide and apply to that pane's next key. */
	const pressKey = useCallback(
		(key: ExtraKey) => {
			const handle = handlesRef.current[activeRef.current] ?? handlesRef.current.primary;
			if (key.kind === 'modifier') setSticky({ ...modifiersRef.current, [key.id]: !modifiersRef.current[key.id] });
			else if (key.kind === 'shortcut') {
				setSticky(NO_MODIFIERS);
				handle?.send(extraShortcutSequences[key.id] ?? '', false);
			} else handle?.send(extraKeySequences[key.id] ?? '');
			handle?.focus();
		},
		[setSticky],
	);

	return {
		pageRef,
		split,
		canSplit,
		narrow,
		openPanes,
		activePane,
		setActivePane,
		focusPane,
		toggleSplit,
		closeSplit: () => setSplitOpen(false),
		registerPane,
		settingsApi,
		sessions,
		settingsOpen,
		setSettingsOpen,
		modifiers,
		modifiersRef,
		setSticky,
		pressKey,
		extraKeysVisible: showExtraKeys(settingsApi.settings.extraKeysMode, isTouch),
	};
};

export type TerminalPageValue = ReturnType<typeof useTerminalPage>;
export default useTerminalPage;
