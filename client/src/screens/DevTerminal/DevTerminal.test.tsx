import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import toast from 'react-hot-toast';
import { DialogProvider } from '../../components/Dialog/DialogContext';
import { terminalApi } from '../../utils/api_request/terminal';
import DevTerminal from './DevTerminal';
import { SETTINGS_STORAGE_KEY } from './helpers';

vi.mock('../../utils/api_request/terminal', () => ({
	terminalApi: { status: vi.fn(), sessions: vi.fn(), create: vi.fn(), ticket: vi.fn(), terminate: vi.fn() },
}));
vi.mock('react-hot-toast', () => {
	const toastFn = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() });
	return { default: toastFn };
});

class FakeTerminal {
	static last: FakeTerminal;
	cols = 80;
	rows = 24;
	selection = '';
	options: Record<string, unknown> = {};
	buffer = { active: { baseY: 0, viewportY: 0, type: 'normal' } };
	dataHandler: (data: string) => void = () => undefined;
	keyHandler: (event: KeyboardEvent) => boolean = () => true;
	constructor() {
		FakeTerminal.last = this;
	}
	loadAddon() {}
	open() {}
	onData(callback: (data: string) => void) {
		this.dataHandler = callback;
		return { dispose() {} };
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
	focus() {}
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
	sent: Array<Record<string, unknown>> = [];
	onmessage: ((event: MessageEvent) => void) | null = null;
	onclose: (() => void) | null = null;
	onerror: (() => void) | null = null;
	onopen: (() => void) | null = null;
	constructor() {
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
		expect(socket.sent.filter((frame) => frame.type === 'attach')).toEqual([{ type: 'attach', cursor: 0 }]);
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
		await waitFor(() => expect(toast).toHaveBeenCalledWith('Select text first', { id: 'term-copy' }));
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
