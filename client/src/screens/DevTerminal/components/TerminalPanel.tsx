import { useCallback, useEffect, useRef, useState } from 'react';
import { terminalApi, type TerminalSession } from '../../../utils/api_request/terminal';
import { readStorage, writeStorage } from '../../../utils/storage';
import { useDevContext } from '../context';
import { extraKeySequences, extraShortcutSequences, modifiedTerminalInput } from '../helpers';
const terminalSettingsKey = 'myforever-dev-terminal-settings',
	sessionKey = 'myforever-dev-session',
	cursorKey = 'myforever-dev-cursor';
async function loadAsset(src: string): Promise<void> {
	if (document.querySelector(`script[src="${src}"]`))
		return new Promise((resolve, reject) => {
			const script = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`)!;
			if (script.dataset.loaded === 'true') resolve();
			else {
				script.addEventListener('load', () => resolve(), { once: true });
				script.addEventListener('error', () => reject(new Error('Terminal renderer could not load.')), { once: true });
			}
		});
	await new Promise<void>((resolve, reject) => {
		const s = document.createElement('script');
		s.src = src;
		s.onload = () => {
			s.dataset.loaded = 'true';
			resolve();
		};
		s.onerror = () => reject(new Error('Terminal renderer could not load.'));
		document.head.append(s);
	});
}
export default function TerminalPanel() {
	const v = useDevContext(),
		host = useRef<HTMLDivElement>(null),
		term = useRef<XTermInstance | null>(null),
		fit = useRef<XTermFitAddon | null>(null),
		socket = useRef<WebSocket | null>(null),
		sessionRef = useRef(''),
		sequence = useRef(0),
		retry = useRef(0),
		closed = useRef(false),
		connectRef = useRef<(id: string) => void>(() => {}),
		modifier = useRef({ ctrl: false, alt: false });
	const [activeModifiers, setActiveModifiers] = useState({ ctrl: false, alt: false }),
		[scrollAway, setScrollAway] = useState(false),
		[fullscreen, setFullscreen] = useState(false);
	const [sessions, setSessions] = useState<TerminalSession[]>([]),
		[extraKeys, setExtraKeys] = useState(true),
		[fontSize, setFontSize] = useState(14),
		[busy, setBusy] = useState(false);
	const send = useCallback(
		(value: string, consume = true) => {
			const ws = socket.current;
			if (!ws || ws.readyState !== WebSocket.OPEN) {
				v.setError('Terminal is not connected; key was not sent.');
				return;
			}
			let output = value;
			if (consume && (modifier.current.ctrl || modifier.current.alt)) {
				output = modifiedTerminalInput(value, modifier.current.ctrl, modifier.current.alt);
				modifier.current = { ctrl: false, alt: false };
				setActiveModifiers({ ctrl: false, alt: false });
			}
			ws.send(JSON.stringify({ type: 'input', data: output }));
			term.current?.focus();
		},
		[v],
	);
	const fitTerminal = useCallback(() => {
		try {
			fit.current?.fit();
			if (socket.current?.readyState === WebSocket.OPEN && term.current)
				socket.current.send(JSON.stringify({ type: 'resize', cols: term.current.cols, rows: term.current.rows }));
		} catch {
			/* terminal may not be mounted yet */
		}
	}, []);
	const connect = useCallback(
		async (id: string) => {
			if (closed.current || !id || busy) return;
			setBusy(true);
			v.setError('');
			v.setConnection('AUTHENTICATING');
			try {
				const grant = await terminalApi.ticket(id);
				if (closed.current) return;
				v.setConnection('CONNECTING');
				const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/dev`, [
					'myforever-dev-v1',
					`ticket.${grant.ticket}`,
				]);
				socket.current = ws;
				ws.binaryType = 'arraybuffer';
				ws.onopen = () => {
					fitTerminal();
				};
				ws.onmessage = (event) => {
					if (typeof event.data === 'string') {
						let message: Record<string, unknown>;
						try {
							message = JSON.parse(event.data) as Record<string, unknown>;
						} catch {
							return;
						}
						if (message.type === 'attached' || message.type === 'state') {
							const session = message.session as Record<string, unknown> | undefined;
							if (session) {
								v.setCwd(String(session.cwd || ''));
							}
							if (typeof message.sequence === 'number') {
								sequence.current = message.sequence;
								sessionStorage.setItem(cursorKey, String(sequence.current));
							}
							if (message.type === 'attached') {
								v.setConnection('CONNECTED');
								retry.current = 0;
								term.current?.focus();
								fitTerminal();
							}
						} else if (message.type === 'ready') {
							ws.send(JSON.stringify({ type: 'attach', cursor: sequence.current }));
						} else if (message.type === 'notice') {
							term.current?.write(`\r\n[${String(message.message)}]\r\n`);
						} else if (message.type === 'error') {
							v.setError(String(message.message || 'Terminal input failed.'));
						} else if (message.type === 'authorized') {
							/* renewed */
						}
					} else {
						const bytes = new Uint8Array(event.data);
						if (bytes.length >= 8) {
							const seq = Number(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getBigUint64(0, false));
							if (Number.isSafeInteger(seq)) {
								sequence.current = seq;
								sessionStorage.setItem(cursorKey, String(seq));
							}
							term.current?.write(bytes.subarray(8));
						}
					}
				};
				ws.onerror = () => {};
				ws.onclose = () => {
					if (socket.current === ws) socket.current = null;
					if (closed.current) return;
					v.setConnection('RECONNECTING');
					const wait = Math.min(30000, 750 * Math.pow(1.8, retry.current++)) + Math.random() * 600;
					window.setTimeout(() => connectRef.current(id), wait);
				};
			} catch (error) {
				if ((error as { status?: number }).status === 404) {
					v.setConnection('ERROR');
					v.setError('This terminal session has ended. Start a new session.');
				} else if ((error as { status?: number }).status === 401) {
					v.setConnection('ERROR');
					v.setError('Administrator authentication expired. Reload the page to sign in again.');
				} else {
					v.setConnection('RECONNECTING');
					v.setError(error instanceof Error ? error.message : 'Terminal authorization failed.');
					window.setTimeout(() => connectRef.current(id), Math.min(30000, 750 * Math.pow(1.8, retry.current++)));
				}
			} finally {
				setBusy(false);
			}
		},
		[busy, fitTerminal, v],
	);
	sessionRef.current = v.session;
	connectRef.current = (id) => {
		if (id === sessionRef.current) void connect(id);
	};
	const loadSessions = useCallback(
		async (preferred = '') => {
			const result = await terminalApi.sessions();
			const valid = result.sessions.filter((s) => s.state === 'running');
			let id = preferred || sessionStorage.getItem(sessionKey) || valid.find((s) => !s.connected)?.id || '';
			if (!valid.some((s) => s.id === id)) id = '';
			setSessions(valid);
			if (!id && valid.length === 0) {
				const created = await terminalApi.create();
				id = created.id;
				setSessions([...valid, created]);
			}
			if (id) {
				sessionRef.current = id;
				v.setSession(id);
				sessionStorage.setItem(sessionKey, id);
				sequence.current = Number(sessionStorage.getItem(cursorKey) || '0');
				void connect(id);
			} else {
				v.setConnection('ERROR');
				v.setError('A terminal session is already controlled in another tab. Select New session to start an independent shell.');
			}
		},
		[connect, v],
	);
	const operationsRef = useRef({ send, fitTerminal, loadSessions, setConnection: v.setConnection, setError: v.setError });
	operationsRef.current = { send, fitTerminal, loadSessions, setConnection: v.setConnection, setError: v.setError };
	useEffect(() => {
		let active = true;
		const resizeViewport = () => operationsRef.current.fitTerminal();
		closed.current = false;
		let observer: ResizeObserver | undefined;
		let resizeTimer = 0;
		void (async () => {
			try {
				const saved = JSON.parse(readStorage(terminalSettingsKey, '{}')) as { fontSize?: number; extraKeys?: boolean };
				setFontSize(saved.fontSize || 14);
				setExtraKeys(saved.extraKeys !== false);
				await loadAsset('/assets/xterm/xterm.js');
				if (!active) return;
				await loadAsset('/assets/xterm/addon-fit.js');
				if (!active) return;
				if (!host.current || !window.Terminal || !window.FitAddon) throw new Error('Terminal renderer is unavailable.');
				const css = document.createElement('link');
				css.rel = 'stylesheet';
				css.href = '/assets/xterm/xterm.css';
				document.head.append(css);
				const instance = new window.Terminal({
					cursorBlink: true,
					scrollback: 10000,
					scrollOnUserInput: false,
					fontSize: saved.fontSize || 14,
					fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
					lineHeight: 1.2,
					theme: { background: '#0b1110', foreground: '#e5eee8', cursor: '#67d694', selectionBackground: '#315943' },
				});
				term.current = instance;
				fit.current = new window.FitAddon.FitAddon();
				instance.loadAddon(fit.current);
				instance.open(host.current);
				instance.onData((data) => operationsRef.current.send(data));
				instance.onScroll((position) => setScrollAway(position < instance.buffer.active.baseY));
				instance.attachCustomKeyEventHandler?.((event) => {
					if (event.type === 'keydown' && event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'c') {
						void navigator.clipboard?.writeText(instance.getSelection());
						return false;
					}
					if (event.type === 'keydown' && event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'v') {
						void navigator.clipboard?.readText().then((text) => operationsRef.current.send(text, false));
						return false;
					}
					return true;
				});
				observer = new ResizeObserver(() => {
					window.clearTimeout(resizeTimer);
					resizeTimer = window.setTimeout(() => operationsRef.current.fitTerminal(), 80);
				});
				observer.observe(host.current);
				window.visualViewport?.addEventListener('resize', resizeViewport);
				await operationsRef.current.loadSessions();
			} catch (e) {
				if (!active) return;
				operationsRef.current.setConnection('ERROR');
				operationsRef.current.setError(e instanceof Error ? e.message : 'Terminal could not be initialized.');
			}
		})();
		return () => {
			active = false;
			closed.current = true;
			observer?.disconnect();
			window.clearTimeout(resizeTimer);
			window.visualViewport?.removeEventListener('resize', resizeViewport);
			socket.current?.close(1000, 'terminal view unmounted');
			socket.current = null;
			term.current?.dispose();
			term.current = null;
			fit.current = null;
		};
	}, []);
	function mod(name: 'ctrl' | 'alt') {
		modifier.current = { ...modifier.current, [name]: !modifier.current[name] };
		setActiveModifiers({ ...modifier.current });
		term.current?.focus();
	}
	function saveSettings(size: number, visible: boolean) {
		setFontSize(size);
		setExtraKeys(visible);
		writeStorage(
			terminalSettingsKey,
			JSON.stringify({ fontSize: size, extraKeys: visible, scrollback: 10000, cursorBlink: true, theme: 'midnight' }),
		);
		if (term.current) term.current.options.fontSize = size;
		fitTerminal();
	}
	return (
		<section className='workspace-screen dev-terminal'>
			<header className='screen-heading'>
				<div>
					<p className='eyebrow'>Termux session</p>
					<h1>Developer Terminal</h1>
					<p>
						{v.cwd || 'Termux working directory'} · {v.connection}
					</p>
				</div>
				<div className='button-row'>
					<button className='button' onClick={() => void loadSessions(v.session)}>
						Reconnect
					</button>
					<button
						className='button'
						onClick={() => {
							term.current?.clear();
							term.current?.focus();
						}}>
						Clear
					</button>
					<button className='button' onClick={() => saveSettings(fontSize, !extraKeys)}>
						{extraKeys ? 'Hide' : 'Show'} keys
					</button>
					<button
						className='button'
						onClick={async () => {
							try {
								if (document.fullscreenElement) {
									await document.exitFullscreen();
									setFullscreen(false);
								} else {
									await document.querySelector('.dev-terminal')?.requestFullscreen();
									setFullscreen(true);
								}
								fitTerminal();
							} catch {
								v.setError('Fullscreen is not available in this browser.');
							}
						}}>
						{fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
					</button>
					<button
						className='button'
						onClick={() => {
							if (v.session && confirm('End this terminal process and start a fresh shell?'))
								void terminalApi
									.terminate(v.session)
									.then(async () => {
										sessionRef.current = '';
										socket.current?.close();
										socket.current = null;
										const created = await terminalApi.create();
										term.current?.reset();
										sequence.current = 0;
										await loadSessions(created.id);
									})
									.catch((e) => v.setError(e instanceof Error ? e.message : 'Terminal restart failed.'));
						}}>
						Restart
					</button>
					<button
						className='button'
						onClick={() => {
							const value = prompt('Terminal font size', String(fontSize));
							if (value && Number(value) >= 10 && Number(value) <= 28) saveSettings(Number(value), extraKeys);
						}}>
						Font size
					</button>
					<button
						className='button primary'
						onClick={async () => {
							try {
								const s = await terminalApi.create();
								sequence.current = 0;
								term.current?.reset();
								await loadSessions(s.id);
							} catch (e) {
								v.setError(e instanceof Error ? e.message : 'Could not create terminal session.');
							}
						}}>
						New session
					</button>
				</div>
			</header>
			<div className='terminal-status'>
				<span className={`state-dot ${v.connection.toLowerCase()}`} />
				{v.connection}
				{v.session && (
					<select
						aria-label='Terminal session'
						value={v.session}
						onChange={(e) => {
							sessionRef.current = e.target.value;
							socket.current?.close();
							sequence.current = 0;
							term.current?.reset();
							void loadSessions(e.target.value);
						}}>
						{sessions.map((s) => (
							<option key={s.id} value={s.id}>
								{s.id.slice(0, 8)}
								{s.connected ? ' · active' : ''}
							</option>
						))}
					</select>
				)}
				<button
					className='button danger'
					disabled={!v.session}
					onClick={() => {
						if (v.session && confirm('Terminate this terminal session and its running foreground process?'))
							void terminalApi.terminate(v.session).then(() => {
								v.setSession('');
								sessionRef.current = '';
								socket.current?.close(1000, 'session terminated');
								socket.current = null;
								setSessions([]);
								v.setConnection('IDLE');
								term.current?.reset();
							});
					}}>
					Terminate
				</button>
			</div>
			{v.error && (
				<p className='notice error' role='alert'>
					{v.error}
				</p>
			)}
			{extraKeys && (
				<div className='extra-keys' aria-label='Terminal extra keys'>
					{[
						'ESC',
						'TAB',
						'CTRL',
						'ALT',
						'HOME',
						'END',
						'PGUP',
						'PGDN',
						'UP',
						'DOWN',
						'LEFT',
						'RIGHT',
						'/',
						'-',
						'|',
						'~',
						'CTRL+C',
						'CTRL+D',
						'CTRL+Z',
					].map((key) => (
						<button
							key={key}
							id={key === 'CTRL' ? 'mod-ctrl' : key === 'ALT' ? 'mod-alt' : undefined}
							type='button'
							aria-pressed={key === 'CTRL' ? activeModifiers.ctrl : key === 'ALT' ? activeModifiers.alt : undefined}
							onPointerDown={(e) => e.preventDefault()}
							onClick={() => {
								if (key === 'CTRL' || key === 'ALT') mod(key.toLowerCase() as 'ctrl' | 'alt');
								else if (key.startsWith('CTRL+')) {
									modifier.current = { ctrl: false, alt: false };
									setActiveModifiers({ ctrl: false, alt: false });
									send(extraShortcutSequences[key], false);
								} else {
									const k = key === '/' ? 'SLASH' : key === '-' ? 'MINUS' : key === '|' ? 'PIPE' : key === '~' ? 'TILDE' : key;
									send(extraKeySequences[k]);
								}
							}}>
							{key}
						</button>
					))}
				</div>
			)}
			{scrollAway && (
				<button
					className='button scroll-bottom'
					onClick={() => {
						term.current?.scrollToBottom();
						setScrollAway(false);
						term.current?.focus();
					}}>
					Scroll to bottom
				</button>
			)}
			<div className='terminal-frame' ref={host} onClick={() => term.current?.focus()}>
				<div className='terminal-host' aria-label='Interactive Termux terminal' />
			</div>
			<div className='toolbar-row'>
				<span>PTY session persists across browser reconnects. Commands run as the Termux user.</span>
				<button className='button' onClick={() => term.current?.focus()}>
					Focus terminal
				</button>
				<button
					className='button'
					onClick={async () => {
						const selection = term.current?.getSelection() || '';
						if (!selection) return;
						try {
							await navigator.clipboard.writeText(selection);
						} catch {
							prompt('Copy selected terminal text:', selection);
						}
						term.current?.focus();
					}}>
					Copy selection
				</button>
				<button
					className='button'
					onClick={async () => {
						try {
							const text = await navigator.clipboard.readText();
							if (/[\r\n]/.test(text) && !confirm('This clipboard text contains a newline. Pasting it may run shell commands. Continue?'))
								return;
							send(text, false);
						} catch {
							const text = prompt('Paste text into the terminal. Newlines can run commands:', '') || '';
							if (text) send(text, false);
						}
						term.current?.focus();
					}}>
					Paste
				</button>
			</div>
		</section>
	);
}
