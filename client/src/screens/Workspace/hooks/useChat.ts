import { useCallback, useEffect, useRef, useState } from 'react';
import { readStorage, writeStorage } from '../../../utils/storage';
import { CHAT_MAX_TEXT, CHAT_NAME_RE } from '../helpers/text';

export type ChatMessage = { id: string; name: string; text: string; time: string };
export type ChatStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting';

const NAME_KEY = 'myforever-chat-name';
const HISTORY_LIMIT = 60;

function toMessage(value: unknown): ChatMessage | null {
	if (!value || typeof value !== 'object') return null;
	const raw = value as Record<string, unknown>;
	if (typeof raw.text !== 'string') return null;
	return {
		id: String(raw.id ?? `${raw.time}-${raw.name}`),
		name: String(raw.name ?? 'Guest'),
		text: raw.text,
		time: String(raw.time ?? ''),
	};
}

export function backoffDelay(attempt: number): number {
	return Math.min(30000, 1000 * 2 ** Math.min(attempt, 5));
}

/**
 * Community chat over `/ws/chat` (chat.py). The socket only depends on the joined name, never on
 * keystrokes; it reconnects with exponential backoff until the user leaves.
 */
export default function useChat() {
	const [draftName, setDraftName] = useState(() => readStorage(NAME_KEY));
	const [joinedName, setJoinedName] = useState('');
	const [status, setStatus] = useState<ChatStatus>('idle');
	const [online, setOnline] = useState<number | null>(null);
	const [messages, setMessages] = useState<ChatMessage[]>([]);
	const [error, setError] = useState('');
	const socket = useRef<WebSocket | null>(null);

	useEffect(() => {
		if (!joinedName) return;
		let attempt = 0;
		let timer = 0;
		let closed = false;
		const connect = () => {
			setStatus(attempt ? 'reconnecting' : 'connecting');
			const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
			const ws = new WebSocket(`${scheme}://${window.location.host}/ws/chat`);
			socket.current = ws;
			ws.onopen = () => {
				attempt = 0;
				setStatus('connected');
				setError('');
				ws.send(JSON.stringify({ type: 'join', username: joinedName }));
			};
			ws.onmessage = (event) => {
				let data: Record<string, unknown>;
				try {
					data = JSON.parse(String(event.data)) as Record<string, unknown>;
				} catch {
					return;
				}
				if (data.type === 'init') {
					const history = Array.isArray(data.history) ? data.history : [];
					setMessages(
						history
							.map(toMessage)
							.filter((m): m is ChatMessage => m !== null)
							.slice(-HISTORY_LIMIT),
					);
					if (typeof data.online === 'number') setOnline(data.online);
				} else if (data.type === 'presence') {
					if (typeof data.online === 'number') setOnline(data.online);
				} else if (data.type === 'message') {
					const next = toMessage(data);
					if (next) setMessages((old) => [...old, next].slice(-HISTORY_LIMIT));
				} else if (data.type === 'error') setError(String(data.message || 'Chat error'));
			};
			ws.onclose = () => {
				if (socket.current === ws) socket.current = null;
				if (closed) return;
				setStatus('reconnecting');
				timer = window.setTimeout(connect, backoffDelay(attempt++));
			};
		};
		connect();
		return () => {
			closed = true;
			window.clearTimeout(timer);
			const ws = socket.current;
			socket.current = null;
			ws?.close(1000, 'leave');
			setStatus('idle');
			setOnline(null);
		};
	}, [joinedName]);

	const join = useCallback((): boolean => {
		const name = draftName.trim();
		if (!CHAT_NAME_RE.test(name)) {
			setError('Use 2–24 letters, numbers, spaces, dots, _ or -.');
			return false;
		}
		writeStorage(NAME_KEY, name);
		setError('');
		setDraftName(name);
		setJoinedName(name);
		return true;
	}, [draftName]);

	const leave = useCallback(() => {
		setJoinedName('');
		setMessages([]);
		setError('');
	}, []);

	const send = useCallback((text: string): boolean => {
		const value = text.trim();
		const ws = socket.current;
		if (!value || value.length > CHAT_MAX_TEXT || !ws || ws.readyState !== WebSocket.OPEN) return false;
		ws.send(JSON.stringify({ type: 'message', text: value }));
		return true;
	}, []);

	return { draftName, setDraftName, joinedName, status, online, messages, error, join, leave, send };
}

export type ChatState = ReturnType<typeof useChat>;
