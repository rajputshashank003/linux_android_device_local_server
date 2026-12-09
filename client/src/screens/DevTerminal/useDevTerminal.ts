import { useCallback, useEffect, useMemo, useRef } from 'react';
import toast from 'react-hot-toast';
import { useDialog } from '../../components/Dialog/DialogContext';
import { useTerminalPageContext } from './context';
import { modifiedTerminalInput } from './helpers';
import { TERMINAL_THEMES } from './themes';
import useClipboard from './useClipboard';
import useFullscreen from './useFullscreen';
import { paneSessions, type PaneId } from './useSessions';
import useTerminalSocket, { type SocketApi } from './useTerminalSocket';
import { NO_MODIFIERS } from './useTerminalPage';
import useXterm from './useXterm';

/**
 * One terminal pane: its own xterm, PTY socket, session selection (from the page's shared list), clipboard and
 * fullscreen. Toast ids carry the pane id so two panes never replace each other's messages.
 */
const useDevTerminal = (pane: PaneId) => {
	const page = useTerminalPageContext();
	const { confirm } = useDialog();
	const rootRef = useRef<HTMLElement>(null);
	const hostRef = useRef<HTMLDivElement>(null);
	const pastingRef = useRef(false);
	const socketRef = useRef<SocketApi | null>(null);
	const actionsRef = useRef<{ copy: () => unknown; paste: (text: string | null) => unknown }>({
		copy: () => undefined,
		paste: () => undefined,
	});
	const { settingsApi, modifiersRef, setSticky, registerPane, openPanes } = page;
	const { settings, stepFontSize, resetFontSize } = settingsApi;

	/** Sends input, applying sticky CTRL/ALT to the next key (never to pastes). */
	const sendInput = useCallback(
		(data: string, consumeModifiers = true) => {
			let output = data;
			const sticky = modifiersRef.current;
			if (consumeModifiers && (sticky.ctrl || sticky.alt)) {
				output = modifiedTerminalInput(data, sticky.ctrl, sticky.alt);
				setSticky(NO_MODIFIERS);
			}
			if (!socketRef.current?.send(output)) toast.error('Terminal is not connected; input was not sent.', { id: `term-offline-${pane}` });
		},
		[modifiersRef, pane, setSticky],
	);

	const xterm = useXterm(hostRef, settings, {
		onData: (data) => sendInput(data, !pastingRef.current),
		onResize: (cols, rows) => socketRef.current?.resize(cols, rows),
		onCopy: () => void actionsRef.current.copy(),
		onPaste: (text) => void actionsRef.current.paste(text),
		onFontStep: (delta) => (delta === 0 ? resetFontSize() : stepFontSize(delta)),
	});
	const socket = useTerminalSocket({
		onOutput: xterm.write,
		onReset: xterm.reset,
		onNotice: (message) => toast(message, { id: `term-notice-${pane}` }),
	});
	socketRef.current = socket;
	const { open: openSocket, close: closeSocket } = socket;
	const link = useMemo(() => ({ release: closeSocket, restore: openSocket }), [closeSocket, openSocket]);
	const sessions = useMemo(() => paneSessions(page.sessions, pane, link, openPanes), [page.sessions, pane, link, openPanes]);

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
	const clipboard = useClipboard({
		getSelection: xterm.getSelection,
		paste: pasteRaw,
		focus: xterm.focus,
		confirm,
		toastSuffix: `-${pane}`,
	});
	actionsRef.current = { copy: clipboard.copy, paste: clipboard.pasteText };
	const fullscreen = useFullscreen(rootRef);

	// The socket opens only once xterm exists, so replayed output is never written into nothing.
	const { activeId, refresh } = sessions;
	useEffect(() => {
		if (!xterm.ready) return;
		if (activeId) openSocket(activeId);
		else closeSocket();
	}, [xterm.ready, activeId, openSocket, closeSocket]);

	// A session that ended elsewhere (or on a backend restart) drops out of the list.
	useEffect(() => {
		if (socket.status === 'ended') void refresh();
	}, [socket.status, refresh]);

	const { focus } = xterm;
	useEffect(() => registerPane(pane, { send: sendInput, focus }), [registerPane, pane, sendInput, focus]);

	return {
		pane,
		rootRef,
		hostRef,
		xterm,
		socket,
		sessions,
		clipboard,
		fullscreen,
		settingsApi,
		theme: TERMINAL_THEMES[settings.theme],
		setSettingsOpen: page.setSettingsOpen,
	};
};

export type DevTerminalValue = ReturnType<typeof useDevTerminal>;
export default useDevTerminal;
