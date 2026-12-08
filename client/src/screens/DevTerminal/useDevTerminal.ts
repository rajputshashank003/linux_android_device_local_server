import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useDialog } from '../../components/Dialog/DialogContext';
import { extraKeySequences, extraShortcutSequences, modifiedTerminalInput, showExtraKeys, type ExtraKey } from './helpers';
import { TERMINAL_THEMES } from './themes';
import useClipboard from './useClipboard';
import useFullscreen from './useFullscreen';
import useSessions from './useSessions';
import useTerminalSettings from './useTerminalSettings';
import useTerminalSocket, { type SocketApi } from './useTerminalSocket';
import useXterm from './useXterm';

export type Modifiers = { ctrl: boolean; alt: boolean };
const NO_MODIFIERS: Modifiers = { ctrl: false, alt: false };

const detectTouch = (): boolean =>
	(typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) || navigator.maxTouchPoints > 0;

/** Wires settings, xterm, the PTY socket, sessions, clipboard and the extra-keys modifiers together. */
const useDevTerminal = () => {
	const { confirm } = useDialog();
	const [modifiers, setModifiers] = useState<Modifiers>(NO_MODIFIERS);
	const [settingsOpen, setSettingsOpen] = useState(false);
	const rootRef = useRef<HTMLElement>(null);
	const hostRef = useRef<HTMLDivElement>(null);
	const modifiersRef = useRef(modifiers);
	const pastingRef = useRef(false);
	const socketRef = useRef<SocketApi | null>(null);
	const actionsRef = useRef<{ copy: () => unknown; paste: (text: string | null) => unknown }>({
		copy: () => undefined,
		paste: () => undefined,
	});
	const settingsApi = useTerminalSettings();
	const { settings, stepFontSize, resetFontSize } = settingsApi;
	modifiersRef.current = modifiers;

	const setSticky = useCallback((next: Modifiers) => {
		modifiersRef.current = next;
		setModifiers(next);
	}, []);

	/** Sends input, applying sticky CTRL/ALT to the next key (never to pastes). */
	const sendInput = useCallback(
		(data: string, consumeModifiers = true) => {
			let output = data;
			const sticky = modifiersRef.current;
			if (consumeModifiers && (sticky.ctrl || sticky.alt)) {
				output = modifiedTerminalInput(data, sticky.ctrl, sticky.alt);
				setSticky(NO_MODIFIERS);
			}
			if (!socketRef.current?.send(output)) toast.error('Terminal is not connected; input was not sent.', { id: 'term-offline' });
		},
		[setSticky],
	);

	const xterm = useXterm(hostRef, rootRef, settings, {
		onData: (data) => sendInput(data, !pastingRef.current),
		onResize: (cols, rows) => socketRef.current?.resize(cols, rows),
		onCopy: () => void actionsRef.current.copy(),
		onPaste: (text) => void actionsRef.current.paste(text),
		onFontStep: (delta) => (delta === 0 ? resetFontSize() : stepFontSize(delta)),
	});
	const socket = useTerminalSocket({
		onOutput: xterm.write,
		onReset: xterm.reset,
		onNotice: (message) => toast(message, { id: 'term-notice' }),
	});
	socketRef.current = socket;
	const sessions = useSessions({ confirm, release: socket.close, restore: socket.open });

	const pasteIntoTerm = xterm.paste;
	// xterm's paste() applies bracketed paste and emits through onData; mark it so modifiers are not applied.
	const pasteRaw = useCallback(
		(text: string) => {
			pastingRef.current = true;
			try {
				pasteIntoTerm(text);
			} finally {
				pastingRef.current = false;
			}
		},
		[pasteIntoTerm],
	);
	const clipboard = useClipboard({ getSelection: xterm.getSelection, paste: pasteRaw, focus: xterm.focus, confirm });
	actionsRef.current = { copy: clipboard.copy, paste: clipboard.pasteText };
	const fullscreen = useFullscreen(rootRef);

	// The socket opens only once xterm exists, so replayed output is never written into nothing.
	const { activeId } = sessions;
	const { open: openSocket, close: closeSocket } = socket;
	useEffect(() => {
		if (!xterm.ready) return;
		if (activeId) openSocket(activeId);
		else closeSocket();
	}, [xterm.ready, activeId, openSocket, closeSocket]);

	// A session that ended elsewhere (or on a backend restart) drops out of the list.
	const { refresh } = sessions;
	useEffect(() => {
		if (socket.status === 'ended') void refresh();
	}, [socket.status, refresh]);

	const pressKey = useCallback(
		(key: ExtraKey) => {
			if (key.kind === 'modifier') {
				setSticky({ ...modifiersRef.current, [key.id]: !modifiersRef.current[key.id] });
			} else if (key.kind === 'shortcut') {
				setSticky(NO_MODIFIERS);
				sendInput(extraShortcutSequences[key.id] ?? '', false);
			} else sendInput(extraKeySequences[key.id] ?? '');
			xterm.focus();
		},
		[sendInput, setSticky, xterm],
	);

	const isTouch = useMemo(detectTouch, []);
	const theme = TERMINAL_THEMES[settings.theme];

	return {
		rootRef,
		hostRef,
		xterm,
		socket,
		sessions,
		clipboard,
		fullscreen,
		settingsApi,
		theme,
		modifiers,
		pressKey,
		extraKeysVisible: showExtraKeys(settings.extraKeysMode, isTouch),
		settingsOpen,
		setSettingsOpen,
	};
};

export type DevTerminalValue = ReturnType<typeof useDevTerminal>;
export default useDevTerminal;
