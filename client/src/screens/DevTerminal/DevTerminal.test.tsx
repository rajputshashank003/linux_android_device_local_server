import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import toast from 'react-hot-toast';
import { DialogProvider } from '../../components/Dialog/DialogContext';
import { EmbeddedContext } from '../../components/ToolPanel/embedded';
import { terminalApi } from '../../utils/api_request/terminal';
import DevTerminal from './DevTerminal';
import { SETTINGS_STORAGE_KEY } from './helpers';
import { SESSION_STORAGE_KEYS } from './useSessions';
import { SPLIT_STORAGE_KEY } from './useTerminalPage';

vi.mock('../../utils/api_request/terminal', () => ({
	terminalApi: { status: vi.fn(), sessions: vi.fn(), create: vi.fn(), ticket: vi.fn(), terminate: vi.fn() },
}));
vi.mock('react-hot-toast', () => {
	const toastFn = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() });
	return { default: toastFn };
});

class FakeTerminal {
	static last: FakeTerminal;
	static instances: FakeTerminal[] = [];
	cols = 80;
	rows = 24;
	selection = '';
	options: Record<string, unknown> = {};
	buffer = { active: { baseY: 0, viewportY: 0, type: 'normal' } };
	dataHandler: (data: string) => void = () => undefined;
	keyHandler: (event: KeyboardEvent) => boolean = () => true;
	focused = 0;
	constructor() {
		FakeTerminal.last = this;
		FakeTerminal.instances.push(this);
	}
	loadAddon() {}
	open() {}
	onData(callback: (data: string) => void) {
		this.dataHandler = callback;
		return { dispose() {} };
	}
	onRender() {
		return { dispose: () => undefined };
	}
	onScroll() {
		return { dispose() {} };
	}
	attachCustomKeyEventHandler(callback: (event: KeyboardEvent) => boolean) {
		this.keyHandler = callback;
	}
	paste(text: string) {
		this.dataHandler(text);
	}
	focus() {
		this.focused++;
	}
	clear() {}
	reset() {}
	scrollToBottom() {}
	scrollLines() {}
	write() {}
	getSelection() {
		return this.selection;
	}
	dispose() {}
}
class FakeWebSocket {
	static instances: FakeWebSocket[] = [];
	readyState = 0;
	binaryType = '';
	protocols: string[];
	sent: Array<Record<string, unknown>> = [];
	onmessage: ((event: MessageEvent) => void) | null = null;
	onclose: (() => void) | null = null;
	onerror: (() => void) | null = null;
	onopen: (() => void) | null = null;
	constructor(_url: string, protocols: string[]) {
		this.protocols = protocols;
		FakeWebSocket.instances.push(this);
	}
	send(value: string) {
		this.sent.push(JSON.parse(value) as Record<string, unknown>);
	}
	close() {
		this.readyState = 3;
	}
	receive(value: unknown) {
		act(() => this.onmessage?.({ data: JSON.stringify(value) } as MessageEvent));
	}
	attach(cwd = shells[0].cwd) {
		this.readyState = 1;
		this.receive({ type: 'ready', session: { sequence: 0 } });
		this.receive({ type: 'attached', sequence: 0, session: { cwd } });
	}
	inputs() {
		return this.sent.filter((frame) => frame.type === 'input').map((frame) => frame.data);
	}
}

const status = { available: true, shell: 'bash', activeSessions: 1, maximumSessions: 3, availableMemoryBytes: 1e9, memoryPressure: false };
const shells = [
	{ id: 'session-one', state: 'running', createdAt: 1, cwd: '/data/data/com.termux/files/home' },
	{ id: 'session-two', state: 'running', createdAt: 2, cwd: '/data/data/com.termux/files/home/site', connected: true },
];

const renderTerminal = () =>
	render(
		<DialogProvider>
			<DevTerminal />
		</DialogProvider>,
	);

/** Renders, waits for the socket and completes the ready → attach → attached handshake. */
const connected = async () => {
	renderTerminal();
	await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));
	const socket = FakeWebSocket.instances[0];
	socket.readyState = 1;
	socket.receive({ type: 'ready', session: { sequence: 0 } });
	socket.receive({ type: 'attached', sequence: 0, session: { cwd: shells[0].cwd } });
	await screen.findByText('Connected');
	return socket;
};

const keydown = (key: string, extra: Partial<KeyboardEvent> = {}) =>
	({
		type: 'keydown',
		key,
		ctrlKey: true,
		shiftKey: true,
		metaKey: false,
		altKey: false,
		preventDefault: vi.fn(),
		...extra,
	}) as unknown as KeyboardEvent;

beforeEach(() => {
	FakeWebSocket.instances = [];
	FakeTerminal.instances = [];
	window.localStorage.clear();
	window.sessionStorage.clear();
	Object.defineProperty(window, 'Terminal', { configurable: true, value: FakeTerminal });
	Object.defineProperty(window, 'FitAddon', {
		configurable: true,
		value: {
			FitAddon: class {
				fit() {}
			},
		},
	});
	vi.stubGlobal('WebSocket', FakeWebSocket);
	vi.stubGlobal(
		'ResizeObserver',
		class {
			observe() {}
			disconnect() {}
		},
	);
	vi.mocked(terminalApi.status).mockResolvedValue(status);
	vi.mocked(terminalApi.sessions).mockResolvedValue({ sessions: [shells[0]] });
	vi.mocked(terminalApi.create).mockResolvedValue({ id: 'session-new', state: 'running' });
	vi.mocked(terminalApi.ticket).mockResolvedValue({ ticket: 'one-use-ticket' });
	vi.mocked(terminalApi.terminate).mockResolvedValue({ closed: true });
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

describe('DevTerminal', () => {
	it('sends exactly one attach frame, only after the server ready frame', async () => {
		vi.mocked(terminalApi.sessions).mockResolvedValue({ sessions: [] });
		renderTerminal();
		await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));
		expect(terminalApi.create).toHaveBeenCalledTimes(1);
		const socket = FakeWebSocket.instances[0];
		socket.readyState = 1;
		expect(socket.sent.map((frame) => frame.type)).not.toContain('attach');
		socket.receive({ type: 'ready', session: { id: 'session-new' } });
		socket.receive({ type: 'ready', session: { id: 'session-new' } });
		expect(socket.sent.filter((frame) => frame.type === 'attach')).toEqual([{ type: 'attach', cursor: 0, flow: true, renew: true }]);
	});

	it('shows the shell-unavailable state from the status endpoint', async () => {
		vi.mocked(terminalApi.status).mockResolvedValue({ ...status, available: false });
		renderTerminal();
		expect(await screen.findByText('Shell unavailable')).toBeInTheDocument();
		expect(terminalApi.sessions).not.toHaveBeenCalled();
	});

	it('warns about low memory and does not start a shell', async () => {
		vi.mocked(terminalApi.status).mockResolvedValue({ ...status, memoryPressure: true });
		vi.mocked(terminalApi.sessions).mockResolvedValue({ sessions: [] });
		renderTerminal();
		expect(await screen.findByText(/below the 128 MiB safety threshold/)).toBeInTheDocument();
		for (const button of screen.getAllByRole('button', { name: 'New session' })) expect(button).toBeDisabled();
		expect(terminalApi.create).not.toHaveBeenCalled();
	});

	it('labels sessions by index and folder', async () => {
		vi.mocked(terminalApi.sessions).mockResolvedValue({ sessions: shells });
		renderTerminal();
		expect(await screen.findByRole('tab', { name: 'Shell 1' })).toHaveAttribute('aria-selected', 'true');
		expect(screen.getByRole('tab', { name: 'Shell 2 · site' })).toBeInTheDocument();
	});

	it('keeps other sessions and reconnects when terminate fails', async () => {
		vi.mocked(terminalApi.sessions).mockResolvedValue({ sessions: shells });
		await connected();
		vi.mocked(terminalApi.terminate).mockRejectedValueOnce(new Error('Server busy'));
		await userEvent.click(screen.getByRole('button', { name: 'End session' }));
		await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'End session' }));
		await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Server busy'));
		expect(screen.getAllByRole('tab')).toHaveLength(2);
		await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(2));
	});

	it('terminates only the active session and switches to the remaining one', async () => {
		vi.mocked(terminalApi.sessions).mockResolvedValue({ sessions: shells });
		await connected();
		vi.mocked(terminalApi.sessions).mockResolvedValue({ sessions: [shells[1]] });
		await userEvent.click(screen.getByRole('button', { name: 'End session' }));
		await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'End session' }));
		await waitFor(() => expect(terminalApi.terminate).toHaveBeenCalledWith('session-one'));
		expect(await screen.findByRole('tab', { name: 'Shell 1 · site' })).toHaveAttribute('aria-selected', 'true');
		await waitFor(() => expect(terminalApi.ticket).toHaveBeenLastCalledWith('session-two', 'connect'));
	});

	it('asks before a multi-line paste (Ctrl+Shift+V) and pastes only when confirmed', async () => {
		const socket = await connected();
		const readText = vi.fn().mockResolvedValue('echo one\necho two');
		Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText, writeText: vi.fn() } });
		act(() => void FakeTerminal.last.keyHandler(keydown('V')));
		expect(await screen.findByText('Paste multiple lines?')).toBeInTheDocument();
		await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
		expect(socket.inputs()).toEqual([]);
		await userEvent.click(screen.getByRole('button', { name: 'Paste' }));
		await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Paste' }));
		await waitFor(() => expect(socket.inputs()).toEqual(['echo one\necho two']));
	});

	it('pastes a large single-line text without blocking on size', async () => {
		const socket = await connected();
		const big = 'x'.repeat(100 * 1024);
		Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: vi.fn().mockResolvedValue(big) } });
		await userEvent.click(screen.getByRole('button', { name: 'Paste' }));
		await waitFor(() => expect(socket.inputs().join('')).toBe(big));
	});

	it('copies the selection with Ctrl+Shift+C and asks to select text first otherwise', async () => {
		await connected();
		const writeText = vi.fn().mockResolvedValue(undefined);
		Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
		act(() => void FakeTerminal.last.keyHandler(keydown('C')));
		await waitFor(() => expect(toast).toHaveBeenCalledWith('Select text first', { id: 'term-copy-primary' }));
		FakeTerminal.last.selection = 'hello';
		act(() => void FakeTerminal.last.keyHandler(keydown('C')));
		await waitFor(() => expect(writeText).toHaveBeenCalledWith('hello'));
	});

	it('applies sticky CTRL from the extra-keys row to the next key', async () => {
		window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ extraKeysMode: 'on' }));
		const socket = await connected();
		await userEvent.click(screen.getByRole('button', { name: 'Control modifier' }));
		expect(screen.getByRole('button', { name: 'Control modifier' })).toHaveAttribute('aria-pressed', 'true');
		await userEvent.click(screen.getByRole('button', { name: 'Up arrow' }));
		act(() => FakeTerminal.last.dataHandler('c'));
		expect(socket.inputs()).toEqual(['\x1b[1;5A', 'c']);
	});

	it('saves settings without clobbering other stored fields', async () => {
		window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ classicOnly: 'kept' }));
		await connected();
		await userEvent.click(screen.getByRole('button', { name: 'Terminal settings' }));
		fireEvent.change(screen.getByRole('slider'), { target: { value: '20' } });
		await userEvent.click(screen.getByRole('radio', { name: /Paper/ }));
		const stored = JSON.parse(window.localStorage.getItem(SETTINGS_STORAGE_KEY) ?? '{}');
		expect(stored).toMatchObject({ classicOnly: 'kept', fontSize: 20, theme: 'paper' });
		expect(FakeTerminal.last.options.fontSize).toBe(20);
	});

	it('says in Settings whether shells survive a server restart', async () => {
		vi.mocked(terminalApi.status).mockResolvedValue({ ...status, persistentSessions: false });
		await connected();
		await userEvent.click(screen.getByRole('button', { name: 'Terminal settings' }));
		expect(screen.getByText(/Shells end if the server restarts/)).toBeInTheDocument();
	});

	it('follows fullscreenchange so the label never goes stale after Esc', async () => {
		Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true });
		await connected();
		const root = screen.getByRole('region', { name: 'Terminal' });
		Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: root });
		act(() => void document.dispatchEvent(new Event('fullscreenchange')));
		expect(screen.getByRole('button', { name: 'Exit fullscreen' })).toBeInTheDocument();
		Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null });
		act(() => void document.dispatchEvent(new Event('fullscreenchange')));
		expect(screen.getByRole('button', { name: 'Fullscreen' })).toBeInTheDocument();
	});
});

const pane = (name: string) => screen.getByRole('region', { name });
const ticketsFor = (purpose = 'connect') =>
	vi
		.mocked(terminalApi.ticket)
		.mock.calls.filter((call) => (call[1] ?? 'connect') === purpose)
		.map((call) => call[0]);

describe('DevTerminal split view', () => {
	it('opens a second pane with its own xterm, socket and a new shell, and closes back to one pane', async () => {
		vi.mocked(terminalApi.create).mockResolvedValue({ id: 'session-new', state: 'running', createdAt: 5 });
		await connected();
		await userEvent.click(screen.getByRole('button', { name: 'Split terminal' }));
		expect(window.localStorage.getItem(SPLIT_STORAGE_KEY)).toBe('1');
		await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(2));
		expect(FakeTerminal.instances).toHaveLength(2);
		// Only one shell existed and the first pane holds it, so exactly one new shell is started for the second pane.
		expect(terminalApi.create).toHaveBeenCalledTimes(1);
		expect(ticketsFor()).toEqual(['session-one', 'session-new']);
		expect(window.sessionStorage.getItem(SESSION_STORAGE_KEYS.secondary)).toBe('session-new');
		expect(pane('Terminal 1')).toBeInTheDocument();
		expect(within(pane('Terminal 2')).getByRole('tab', { name: 'Shell 2' })).toHaveAttribute('aria-selected', 'true');
		expect(screen.getByRole('separator', { name: 'Resize terminals' })).toBeInTheDocument();

		await userEvent.click(within(pane('Terminal 2')).getByRole('button', { name: 'Close this pane' }));
		expect(screen.queryByRole('separator')).not.toBeInTheDocument();
		expect(pane('Terminal')).toBeInTheDocument();
		expect(FakeWebSocket.instances[1].readyState).toBe(3); // the second pane's socket is released; its shell keeps running
		expect(FakeWebSocket.instances[0].readyState).toBe(1);
		expect(window.localStorage.getItem(SPLIT_STORAGE_KEY)).toBe('0');
	});

	it('restores the split and gives each pane a different session (never the one the other pane holds)', async () => {
		window.localStorage.setItem(SPLIT_STORAGE_KEY, '1');
		// Both panes remember the same session (e.g. copied storage): the second pane must pick another one.
		window.sessionStorage.setItem(SESSION_STORAGE_KEYS.primary, 'session-two');
		window.sessionStorage.setItem(SESSION_STORAGE_KEYS.secondary, 'session-two');
		vi.mocked(terminalApi.sessions).mockResolvedValue({ sessions: [shells[0], { ...shells[1], connected: false }] });
		renderTerminal();
		await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(2));
		expect(terminalApi.create).not.toHaveBeenCalled();
		expect(new Set(ticketsFor())).toEqual(new Set(['session-one', 'session-two']));
		expect(within(pane('Terminal 1')).getByRole('tab', { name: 'Shell 2 · site' })).toHaveAttribute('aria-selected', 'true');
		expect(within(pane('Terminal 2')).getByRole('tab', { name: 'Shell 1' })).toHaveAttribute('aria-selected', 'true');
		expect(terminalApi.status).toHaveBeenCalledTimes(1); // one shared list and status for both panes
		expect(terminalApi.sessions).toHaveBeenCalledTimes(1);
	});

	it('stays a single pane inside the tool side panel and keeps the saved split for the page', async () => {
		window.localStorage.setItem(SPLIT_STORAGE_KEY, '1');
		vi.mocked(terminalApi.sessions).mockResolvedValue({ sessions: [shells[0], { ...shells[1], connected: false }] });
		render(
			<EmbeddedContext.Provider value>
				<DialogProvider>
					<DevTerminal />
				</DialogProvider>
			</EmbeddedContext.Provider>,
		);
		await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));
		expect(screen.queryByRole('separator')).not.toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'Split terminal' })).not.toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'Close split view' })).not.toBeInTheDocument();
		expect(window.localStorage.getItem(SPLIT_STORAGE_KEY)).toBe('1');
	});

	it('does not switch a pane to the session shown in the other pane', async () => {
		window.localStorage.setItem(SPLIT_STORAGE_KEY, '1');
		vi.mocked(terminalApi.sessions).mockResolvedValue({ sessions: [shells[0], { ...shells[1], connected: false }] });
		renderTerminal();
		await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(2));
		const other = within(pane('Terminal 1')).getByRole('tab', { name: 'Shell 2 · site' });
		expect(other).toHaveAttribute('data-other-pane', 'true');
		await userEvent.click(other);
		expect(other).toHaveAttribute('aria-selected', 'false');
		expect(FakeWebSocket.instances).toHaveLength(2);
		expect(pane('Terminal 2')).toHaveAttribute('data-active', 'true');
	});

	it('sends extra keys to the active pane and keeps toasts per pane', async () => {
		window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ extraKeysMode: 'on' }));
		window.localStorage.setItem(SPLIT_STORAGE_KEY, '1');
		vi.mocked(terminalApi.sessions).mockResolvedValue({ sessions: [shells[0], { ...shells[1], connected: false }] });
		renderTerminal();
		await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(2));
		const [first, second] = FakeWebSocket.instances;
		first.attach();
		second.attach();
		fireEvent.pointerDown(pane('Terminal 2'));
		await userEvent.click(screen.getByRole('button', { name: 'Up arrow' }));
		expect(second.inputs()).toEqual(['\x1b[A']);
		expect(first.inputs()).toEqual([]);
		fireEvent.pointerDown(pane('Terminal 1'));
		await userEvent.click(screen.getByRole('button', { name: 'Down arrow' }));
		expect(first.inputs()).toEqual(['\x1b[B']);

		second.readyState = 3;
		act(() => (second.onclose as unknown as (event: { code: number }) => void)?.({ code: 4004 })); // taken over: input cannot be queued
		act(() => FakeTerminal.instances[1].dataHandler('x'));
		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith('Terminal is not connected; input was not sent.', { id: 'term-offline-secondary' }),
		);
	});

	it('fullscreen in one pane is never ended by the other pane', async () => {
		Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true });
		window.localStorage.setItem(SPLIT_STORAGE_KEY, '1');
		vi.mocked(terminalApi.sessions).mockResolvedValue({ sessions: [shells[0], { ...shells[1], connected: false }] });
		renderTerminal();
		await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(2));
		const exit = vi.fn().mockResolvedValue(undefined);
		Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exit });
		const right = pane('Terminal 2');
		const left = pane('Terminal 1');
		const request = vi.fn().mockResolvedValue(undefined);
		left.requestFullscreen = request;
		Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: right });
		act(() => void document.dispatchEvent(new Event('fullscreenchange')));
		expect(within(right).getByRole('button', { name: 'Exit fullscreen' })).toBeInTheDocument();
		await userEvent.click(within(left).getByRole('button', { name: 'Fullscreen' }));
		expect(exit).not.toHaveBeenCalled();
		expect(request).toHaveBeenCalledTimes(1);
		Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null });
	});

	it('offers to take over a shell that another tab holds, using a takeover ticket', async () => {
		vi.mocked(terminalApi.ticket).mockRejectedValueOnce(Object.assign(new Error('busy'), { status: 409 }));
		renderTerminal();
		const takeOver = await screen.findByRole('button', { name: 'Take over' });
		expect(screen.getByText(/open in another tab/)).toBeInTheDocument();
		await userEvent.click(takeOver);
		await waitFor(() => expect(terminalApi.ticket).toHaveBeenLastCalledWith('session-one', 'takeover'));
		await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));
		FakeWebSocket.instances[0].attach();
		expect(await screen.findByText('Connected')).toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'Take over' })).not.toBeInTheDocument();
	});

	it('stops and offers "Take back" when another tab takes the shell over (close 4004)', async () => {
		const socket = await connected();
		act(() => (socket.onclose as unknown as (event: { code: number }) => void)?.({ code: 4004 }));
		expect(await screen.findByText('This shell was opened in another tab.')).toBeInTheDocument();
		expect(screen.getByText('Opened elsewhere')).toBeInTheDocument();
		await userEvent.click(screen.getByRole('button', { name: 'Take back' }));
		await waitFor(() => expect(terminalApi.ticket).toHaveBeenLastCalledWith('session-one', 'takeover'));
	});
});
