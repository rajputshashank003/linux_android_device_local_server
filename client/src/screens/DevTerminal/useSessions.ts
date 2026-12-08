import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { terminalApi, type TerminalSession, type TerminalStatus } from '../../utils/api_request/terminal';
import type { ConfirmOptions } from '../../components/Dialog/DialogContext';
import usePolling from '../System/usePolling';
import { pickInitialSession, runningSessions } from './helpers';
import { statusOf } from './keepalive';

export type SessionsPhase = 'loading' | 'ready' | 'unavailable' | 'error';
export type SessionAction = '' | 'create' | 'restart' | 'terminate';

export type SessionsApi = {
	phase: SessionsPhase;
	loadError: string;
	service: TerminalStatus | null;
	sessions: TerminalSession[];
	activeId: string;
	action: SessionAction;
	init: () => Promise<void>;
	refresh: () => Promise<void>;
	select: (id: string) => void;
	create: () => Promise<void>;
	restart: () => Promise<void>;
	terminate: () => Promise<void>;
};

type Options = {
	confirm: (options: ConfirmOptions) => Promise<boolean>;
	/** Detach the socket before a session is deleted, so its close never triggers a reconnect. */
	release: () => void;
	/** Re-attach a session that was released but could not be deleted. */
	restore: (id: string) => void;
};

export const SESSION_STORAGE_KEY = 'myforever-dev-session';
/** The old single, cross-session cursor key that caused reconnect loops. Removed whenever the selection is saved. */
export const LEGACY_CURSOR_KEY = 'myforever-dev-cursor';
export const SESSION_REFRESH_MS = 30000;

const saved = {
	read: (): string => {
		try {
			return window.sessionStorage.getItem(SESSION_STORAGE_KEY) ?? '';
		} catch {
			return '';
		}
	},
	write: (id: string): void => {
		try {
			if (id) window.sessionStorage.setItem(SESSION_STORAGE_KEY, id);
			else window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
			window.sessionStorage.removeItem(LEGACY_CURSOR_KEY);
		} catch {
			/* optional storage */
		}
	},
};

const errorText = (error: unknown, fallback: string): string => (error instanceof Error && error.message ? error.message : fallback);
const ignoreGone = (error: unknown): void => {
	if (statusOf(error) !== 404) throw error; // already gone is fine
};

/** Session list, selection and lifecycle (legacy `load` / `refreshSessions` / create / restart / terminate). */
const useSessions = ({ confirm, release, restore }: Options): SessionsApi => {
	const [phase, setPhase] = useState<SessionsPhase>('loading');
	const [loadError, setLoadError] = useState('');
	const [service, setService] = useState<TerminalStatus | null>(null);
	const [sessions, setSessions] = useState<TerminalSession[]>([]);
	const [activeId, setActiveId] = useState('');
	const [action, setAction] = useState<SessionAction>('');
	const activeRef = useRef('');
	const sessionsRef = useRef<TerminalSession[]>([]);
	const requestRef = useRef(0);
	const initRef = useRef<Promise<void> | null>(null);
	const optionsRef = useRef({ confirm, release, restore });
	optionsRef.current = { confirm, release, restore };
	sessionsRef.current = sessions;

	const select = useCallback((id: string) => {
		activeRef.current = id;
		setActiveId(id);
		saved.write(id);
	}, []);

	const load = useCallback(async (): Promise<TerminalSession[]> => {
		const request = ++requestRef.current;
		const result = await terminalApi.sessions();
		const items = runningSessions(result.sessions ?? []);
		if (request === requestRef.current) setSessions(items);
		return items;
	}, []);

	const refresh = useCallback(async () => {
		try {
			const [status] = await Promise.all([terminalApi.status(), load()]);
			setService(status);
		} catch {
			/* periodic refresh: keep the last known list */
		}
	}, [load]);

	const create = useCallback(async () => {
		setAction('create');
		try {
			const created = await terminalApi.create();
			requestRef.current++; // a refresh that started earlier must not hide the new shell
			setSessions((items) => runningSessions([...items.filter((item) => item.id !== created.id), created]));
			select(created.id);
		} catch (error) {
			toast.error(errorText(error, 'Could not start a new shell.'));
		} finally {
			setAction('');
		}
	}, [select]);

	const runInit = useCallback(async () => {
		setPhase('loading');
		setLoadError('');
		try {
			const status = await terminalApi.status();
			setService(status);
			if (!status.available) {
				setPhase('unavailable');
				return;
			}
			const items = await load();
			setPhase('ready');
			const id = pickInitialSession(items, saved.read());
			if (id) select(id);
			else if (!status.memoryPressure) await create();
		} catch (error) {
			setLoadError(errorText(error, 'The terminal service could not be reached.'));
			setPhase('error');
		}
	}, [create, load, select]);

	// One initialisation at a time, so a double mount can never create two shells.
	const init = useCallback(() => {
		if (!initRef.current) initRef.current = runInit().finally(() => (initRef.current = null));
		return initRef.current;
	}, [runInit]);

	const terminate = useCallback(async () => {
		const id = activeRef.current;
		if (!id) return;
		const ok = await optionsRef.current.confirm({
			title: 'End this session?',
			message: 'The shell and its running foreground process will be stopped. Other sessions keep running.',
			confirmLabel: 'End session',
			danger: true,
		});
		if (!ok || activeRef.current !== id) return;
		setAction('terminate');
		optionsRef.current.release();
		try {
			await terminalApi.terminate(id).catch(ignoreGone);
			requestRef.current++;
			const remaining = sessionsRef.current.filter((item) => item.id !== id);
			setSessions(remaining);
			select(remaining.find((item) => !item.connected)?.id ?? remaining[0]?.id ?? '');
			toast.success('Session ended.');
			void refresh();
		} catch (error) {
			toast.error(errorText(error, 'The session could not be ended.'));
			optionsRef.current.restore(id);
		} finally {
			setAction('');
		}
	}, [refresh, select]);

	const restart = useCallback(async () => {
		const id = activeRef.current;
		if (!id) return;
		const ok = await optionsRef.current.confirm({
			title: 'Restart this shell?',
			message: 'The current shell and its foreground process end, and a fresh shell starts in its place.',
			confirmLabel: 'Restart shell',
			danger: true,
		});
		if (!ok || activeRef.current !== id) return;
		setAction('restart');
		optionsRef.current.release();
		try {
			await terminalApi.terminate(id).catch(ignoreGone);
		} catch (error) {
			toast.error(errorText(error, 'The shell could not be restarted.'));
			optionsRef.current.restore(id);
			setAction('');
			return;
		}
		requestRef.current++;
		setSessions((items) => items.filter((item) => item.id !== id));
		select('');
		try {
			const created = await terminalApi.create();
			setSessions((items) => runningSessions([...items, created]));
			select(created.id);
		} catch (error) {
			toast.error(errorText(error, 'The old shell ended, but a new one could not be started.'));
		} finally {
			setAction('');
			void refresh();
		}
	}, [refresh, select]);

	useEffect(() => {
		void init();
	}, [init]);
	usePolling(() => void refresh(), SESSION_REFRESH_MS, phase === 'ready');

	return { phase, loadError, service, sessions, activeId, action, init, refresh, select, create, restart, terminate };
};

export default useSessions;
