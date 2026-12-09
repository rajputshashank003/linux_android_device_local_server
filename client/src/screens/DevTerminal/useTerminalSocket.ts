import { useCallback, useEffect, useRef, useState } from 'react';
import { terminalApi } from '../../utils/api_request/terminal';
import { TerminalConnection, type ConnectionStatus, type SessionSnapshot } from './connection';

export type SocketHandlers = {
	onOutput: (data: Uint8Array) => void;
	onReset: () => void;
	onNotice: (message: string) => void;
};

export type SocketApi = {
	status: ConnectionStatus;
	message: string;
	live: SessionSnapshot | null;
	open: (id: string) => void;
	close: () => void;
	retry: () => void;
	/** Moves the session here from another tab (that tab is told it was taken over and stops reconnecting). */
	takeOver: () => void;
	send: (data: string) => boolean;
	resize: (cols: number, rows: number) => void;
};

/** A brief blip while connected is not worth a badge flash; show "Reconnecting" only if it lasts. */
export const RECONNECT_GRACE_MS = 1500;

const socketUrl = (): string => `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}/ws/dev`;

const useTerminalSocket = (handlers: SocketHandlers): SocketApi => {
	const [status, setStatus] = useState<ConnectionStatus>('idle');
	const [shown, setShown] = useState<ConnectionStatus>('idle');
	const [message, setMessage] = useState('');
	const [live, setLive] = useState<SessionSnapshot | null>(null);
	const handlersRef = useRef(handlers);
	const connectionRef = useRef<TerminalConnection | null>(null);
	handlersRef.current = handlers;

	useEffect(() => {
		const connection = new TerminalConnection(
			{
				onStatus: (next, text) => {
					setStatus(next);
					setMessage(text);
				},
				onOutput: (data) => handlersRef.current.onOutput(data),
				onReset: () => {
					setLive(null);
					handlersRef.current.onReset();
				},
				onSession: (session) => setLive(session),
				onNotice: (text) => handlersRef.current.onNotice(text),
			},
			{
				ticket: (id, purpose) => terminalApi.ticket(id, purpose),
				createSocket: (protocols) => new WebSocket(socketUrl(), protocols),
				isOnline: () => navigator.onLine !== false,
				isHidden: () => document.visibilityState === 'hidden',
			},
		);
		connectionRef.current = connection;
		const resume = () => {
			if (document.visibilityState !== 'hidden') connection.resume();
		};
		const offline = () => connection.offline();
		document.addEventListener('visibilitychange', resume);
		window.addEventListener('online', resume);
		window.addEventListener('pageshow', resume);
		window.addEventListener('offline', offline);
		return () => {
			document.removeEventListener('visibilitychange', resume);
			window.removeEventListener('online', resume);
			window.removeEventListener('pageshow', resume);
			window.removeEventListener('offline', offline);
			connection.dispose();
			if (connectionRef.current === connection) connectionRef.current = null;
		};
	}, []);

	// Only a reconnect that follows a healthy connection gets the grace period.
	const shownRef = useRef(shown);
	shownRef.current = shown;
	useEffect(() => {
		if (status === 'reconnecting' && shownRef.current === 'connected') {
			const timer = window.setTimeout(() => setShown('reconnecting'), RECONNECT_GRACE_MS);
			return () => window.clearTimeout(timer);
		}
		setShown(status);
		return undefined;
	}, [status]);

	const open = useCallback((id: string) => connectionRef.current?.open(id), []);
	const close = useCallback(() => connectionRef.current?.close(), []);
	const retry = useCallback(() => connectionRef.current?.retry(), []);
	const takeOver = useCallback(() => connectionRef.current?.takeOver(), []);
	const send = useCallback((data: string) => connectionRef.current?.send(data) ?? false, []);
	const resize = useCallback((cols: number, rows: number) => connectionRef.current?.resize(cols, rows), []);

	return { status: shown, message, live, open, close, retry, takeOver, send, resize };
};

export default useTerminalSocket;
