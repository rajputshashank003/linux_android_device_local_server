import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { terminalApi, type TerminalSession, type TerminalStatus } from '../../utils/api_request/terminal';
import type { ConfirmOptions } from '../../components/Dialog/DialogContext';
import usePolling from '../System/usePolling';
import { nextSessionAfterRemoval, pickFreeSession, pickInitialSession, runningSessions } from './helpers';
import { statusOf } from './keepalive';

export type SessionsPhase = 'loading' | 'ready' | 'unavailable' | 'error';
export type SessionAction = '' | 'create' | 'restart' | 'terminate';
export type PaneId = 'primary' | 'secondary';

/** What one pane sees: the shared list plus its own selection and lifecycle actions. */
export type SessionsApi = {
	phase: SessionsPhase;
	loadError: string;
	service: TerminalStatus | null;
	sessions: TerminalSession[];
	activeId: string;
	/** The session the other open pane holds ('' when there is none); a pane never selects it. */
	otherId: string;
	action: SessionAction;
	init: () => Promise<void>;
	refresh: () => Promise<void>;
	select: (id: string) => void;
	create: () => Promise<void>;
	restart: () => Promise<void>;
	terminate: () => Promise<void>;
};

/** A pane's socket: detached before its session is deleted, so the close never triggers a reconnect. */
export type PaneLink = { release: () => void; restore: (id: string) => void };

type Options = {
	confirm: (options: ConfirmOptions) => Promise<boolean>;
	/** The panes currently shown, in priority order (the primary pane always first). */
	panes: readonly PaneId[];
};

/** Per-pane sessionStorage keys; the primary pane keeps the original key so existing tabs reopen their shell. */
export const SESSION_STORAGE_KEYS: Record<PaneId, string> = { primary: 'myforever-dev-session', secondary: 'myforever-dev-session-2' };
export const SESSION_STORAGE_KEY = SESSION_STORAGE_KEYS.primary;
/** The old single, cross-session cursor key that caused reconnect loops. Removed whenever the selection is saved. */
export const LEGACY_CURSOR_KEY = 'myforever-dev-cursor';
export const SESSION_REFRESH_MS = 30000;

const saved = {
	read: (pane: PaneId): string => {
		try {
			return window.sessionStorage.getItem(SESSION_STORAGE_KEYS[pane]) ?? '';
		} catch {
			return '';
		}
	},
	write: (pane: PaneId, id: string): void => {
		try {
			if (id) window.sessionStorage.setItem(SESSION_STORAGE_KEYS[pane], id);
			else window.sessionStorage.removeItem(SESSION_STORAGE_KEYS[pane]);
			window.sessionStorage.removeItem(LEGACY_CURSOR_KEY);
		} catch {
			/* optional storage */
		}
	},
};

const NO_PANES: Record<PaneId, string> = { primary: '', secondary: '' };
const NO_ACTIONS: Record<PaneId, SessionAction> = { primary: '', secondary: '' };
const errorText = (error: unknown, fallback: string): string => (error instanceof Error && error.message ? error.message : fallback);
const ignoreGone = (error: unknown): void => {
	if (statusOf(error) !== 404) throw error; // already gone is fine
};
export const otherPane = (pane: PaneId): PaneId => (pane === 'primary' ? 'secondary' : 'primary');

/**
 * The shared session list (one status/list poll and one initialisation for the whole page) and each pane's
 * selection. Two open panes never hold the same session, because the server allows one controller per session.
 * Opening the second pane picks a free shell, or starts one when none is free and the limit allows.
 */
const useSessions = ({ confirm, panes }: Options) => {
	const [phase, setPhase] = useState<SessionsPhase>('loading');
	const [loadError, setLoadError] = useState('');
	const [service, setService] = useState<TerminalStatus | null>(null);
	const [sessions, setSessions] = useState<TerminalSession[]>([]);
	const [active, setActive] = useState<Record<PaneId, string>>(NO_PANES);
	const [actions, setActions] = useState<Record<PaneId, SessionAction>>(NO_ACTIONS);
	const [initializing, setInitializing] = useState(true);
	const activeRef = useRef<Record<PaneId, string>>({ ...NO_PANES });
	const sessionsRef = useRef<TerminalSession[]>([]);
	const serviceRef = useRef<TerminalStatus | null>(null);
	const panesRef = useRef(panes);
	const requestRef = useRef(0);
	const initRef = useRef<Promise<void> | null>(null);
	const ensureRef = useRef<Record<PaneId, Promise<void> | null>>({ primary: null, secondary: null });
	const ensuredRef = useRef<Record<PaneId, boolean>>({ primary: false, secondary: false });
	const confirmRef = useRef(confirm);
	confirmRef.current = confirm;
	sessionsRef.current = sessions;
	serviceRef.current = service;
	panesRef.current = panes;

	/** The session another open pane holds; a closed pane's (remembered) session is free to use. */
	const heldByOther = useCallback((pane: PaneId): string => {
		const other = otherPane(pane);
		return panesRef.current.includes(other) ? activeRef.current[other] : '';
	}, []);

	const setAction = useCallback((pane: PaneId, value: SessionAction) => setActions((current) => ({ ...current, [pane]: value })), []);

	const select = useCallback(
		(pane: PaneId, id: string) => {
			if (id && id === heldByOther(pane)) return; // the server would answer 409 for a second controller
			activeRef.current = { ...activeRef.current, [pane]: id };
			setActive(activeRef.current);
			saved.write(pane, id);
		},
		[heldByOther],
	);

	const setList = useCallback((items: TerminalSession[]) => {
		sessionsRef.current = items;
		setSessions(items);
	}, []);

	const load = useCallback(async (): Promise<TerminalSession[]> => {
		const request = ++requestRef.current;
		const result = await terminalApi.sessions();
		const items = runningSessions(result.sessions ?? []);
		if (request === requestRef.current) setList(items);
		return items;
	}, [setList]);

	const refresh = useCallback(async () => {
		try {
			const [status] = await Promise.all([terminalApi.status(), load()]);
			setService(status);
		} catch {
			/* periodic refresh: keep the last known list */
		}
	}, [load]);

	const create = useCallback(
		async (pane: PaneId) => {
			setAction(pane, 'create');
			try {
				const created = await terminalApi.create();
				requestRef.current++; // a refresh that started earlier must not hide the new shell
				setList(runningSessions([...sessionsRef.current.filter((item) => item.id !== created.id), created]));
				select(pane, created.id);
			} catch (error) {
				toast.error(errorText(error, 'Could not start a new shell.'));
			} finally {
				setAction(pane, '');
			}
		},
		[select, setAction, setList],
	);

	/** Gives a pane its saved shell, else a free one; starts a shell when none is free (single-flight per pane). */
	const ensurePane = useCallback(
		(pane: PaneId): Promise<void> => {
			const running = ensureRef.current[pane];
			if (running) return running;
			const task = (async () => {
				const items = sessionsRef.current;
				const exclude = [heldByOther(pane)].filter(Boolean);
				const status = serviceRef.current;
				const canCreate = Boolean(status && !status.memoryPressure && items.length < status.maximumSessions);
				const free = pickFreeSession(items, saved.read(pane), exclude);
				// The first pane keeps the original behaviour: any existing shell before starting a new one.
				if (free) select(pane, free);
				else if (pane === 'primary' && items.length) select(pane, pickInitialSession(items, '', exclude));
				else if (canCreate) await create(pane);
				// No free shell and no room: a shell open in another tab can still be taken over from this pane.
				else select(pane, pickInitialSession(items, '', exclude));
			})().finally(() => (ensureRef.current[pane] = null));
			ensureRef.current[pane] = task;
			return task;
		},
		[create, heldByOther, select],
	);

	const runInit = useCallback(async () => {
		setPhase('loading');
		setLoadError('');
		setInitializing(true);
		try {
			const status = await terminalApi.status();
			serviceRef.current = status;
			setService(status);
			if (!status.available) {
				setPhase('unavailable');
				return;
			}
			await load();
			setPhase('ready');
			for (const pane of panesRef.current) {
				ensuredRef.current[pane] = true;
				await ensurePane(pane);
			}
		} catch (error) {
			setLoadError(errorText(error, 'The terminal service could not be reached.'));
			setPhase('error');
		} finally {
			setInitializing(false);
		}
	}, [ensurePane, load]);

	// One initialisation at a time, so a double mount can never create two shells.
	const init = useCallback(() => {
		if (!initRef.current) initRef.current = runInit().finally(() => (initRef.current = null));
		return initRef.current;
	}, [runInit]);

	// Opening the second pane gives it a shell of its own, once per opening (closing it keeps that shell running).
	const secondaryOpen = panes.includes('secondary');
	useEffect(() => {
		if (!secondaryOpen) {
			ensuredRef.current.secondary = false;
			return;
		}
		if (phase !== 'ready' || initializing || ensuredRef.current.secondary) return;
		ensuredRef.current.secondary = true;
		void ensurePane('secondary');
	}, [secondaryOpen, phase, initializing, ensurePane]);

	const terminate = useCallback(
		async (pane: PaneId, link: PaneLink) => {
			const id = activeRef.current[pane];
			if (!id) return;
			const ok = await confirmRef.current({
				title: 'End this session?',
				message: 'The shell and its running foreground process will be stopped. Other sessions keep running.',
				confirmLabel: 'End session',
				danger: true,
			});
			if (!ok || activeRef.current[pane] !== id) return;
			setAction(pane, 'terminate');
			link.release();
			try {
				await terminalApi.terminate(id).catch(ignoreGone);
				requestRef.current++;
				const remaining = sessionsRef.current.filter((item) => item.id !== id);
				setList(remaining);
				select(pane, nextSessionAfterRemoval(remaining, heldByOther(pane)));
				toast.success('Session ended.');
				void refresh();
			} catch (error) {
				toast.error(errorText(error, 'The session could not be ended.'));
				link.restore(id);
			} finally {
				setAction(pane, '');
			}
		},
		[heldByOther, refresh, select, setAction, setList],
	);

	const restart = useCallback(
		async (pane: PaneId, link: PaneLink) => {
			const id = activeRef.current[pane];
			if (!id) return;
			const ok = await confirmRef.current({
				title: 'Restart this shell?',
				message: 'The current shell and its foreground process end, and a fresh shell starts in its place.',
				confirmLabel: 'Restart shell',
				danger: true,
			});
			if (!ok || activeRef.current[pane] !== id) return;
			setAction(pane, 'restart');
			link.release();
			try {
				await terminalApi.terminate(id).catch(ignoreGone);
			} catch (error) {
				toast.error(errorText(error, 'The shell could not be restarted.'));
				link.restore(id);
				setAction(pane, '');
				return;
			}
			requestRef.current++;
			setList(sessionsRef.current.filter((item) => item.id !== id));
			select(pane, '');
			try {
				const created = await terminalApi.create();
				setList(runningSessions([...sessionsRef.current, created]));
				select(pane, created.id);
			} catch (error) {
				toast.error(errorText(error, 'The old shell ended, but a new one could not be started.'));
			} finally {
				setAction(pane, '');
				void refresh();
			}
		},
		[refresh, select, setAction, setList],
	);

	useEffect(() => {
		void init();
	}, [init]);
	usePolling(() => void refresh(), SESSION_REFRESH_MS, phase === 'ready');

	return useMemo(
		() => ({ phase, loadError, service, sessions, active, actions, init, refresh, select, create, restart, terminate }),
		[phase, loadError, service, sessions, active, actions, init, refresh, select, create, restart, terminate],
	);
};

export type TerminalSessions = ReturnType<typeof useSessions>;

/** The per-pane view of the shared sessions (the shape the pane's components have always used). */
export const paneSessions = (all: TerminalSessions, pane: PaneId, link: PaneLink, open: readonly PaneId[]): SessionsApi => {
	const other = otherPane(pane);
	return {
		phase: all.phase,
		loadError: all.loadError,
		service: all.service,
		sessions: all.sessions,
		activeId: all.active[pane],
		otherId: open.includes(other) ? all.active[other] : '',
		action: all.actions[pane],
		init: all.init,
		refresh: all.refresh,
		select: (id) => all.select(pane, id),
		create: () => all.create(pane),
		restart: () => all.restart(pane, link),
		terminate: () => all.terminate(pane, link),
	};
};

export default useSessions;
