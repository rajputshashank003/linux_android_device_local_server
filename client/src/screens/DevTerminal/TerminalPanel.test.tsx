import { act, render, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { terminalApi } from '../../utils/api_request/terminal';
import DevTerminal from './DevTerminal';

vi.mock('../../utils/api_request/terminal', () => ({
	terminalApi: {
		sessions: vi.fn().mockResolvedValue({ sessions: [] }),
		create: vi.fn().mockResolvedValue({ id: 'session-one', state: 'running' }),
		ticket: vi.fn().mockResolvedValue({ ticket: 'one-use-ticket' }),
		terminate: vi.fn(),
	},
}));

class FakeTerminal {
	cols = 80;
	rows = 24;
	options: Record<string, unknown> = {};
	buffer = { active: { baseY: 0 } };
	loadAddon() {}
	open() {}
	onData() {
		return { dispose() {} };
	}
	onScroll() {
		return { dispose() {} };
	}
	attachCustomKeyEventHandler() {}
	focus() {}
	clear() {}
	reset() {}
	scrollToBottom() {}
	scrollLines() {}
	write() {}
	getSelection() {
		return '';
	}
	dispose() {}
}
class FakeFitAddon {
	fit() {}
}
class FakeWebSocket {
	static OPEN = 1;
	static instances: FakeWebSocket[] = [];
	readyState = 0;
	binaryType = '';
	sent: string[] = [];
	onopen: (() => void) | null = null;
	onmessage: ((event: MessageEvent) => void) | null = null;
	onclose: (() => void) | null = null;
	onerror: (() => void) | null = null;
	constructor() {
		FakeWebSocket.instances.push(this);
	}
	send(value: string) {
		this.sent.push(value);
	}
	close() {
		this.readyState = 3;
	}
}

describe('terminal attach handshake', () => {
	it('sends exactly one attach frame, only after the server ready frame', async () => {
		FakeWebSocket.instances = [];
		Object.defineProperty(window, 'Terminal', { configurable: true, value: FakeTerminal });
		Object.defineProperty(window, 'FitAddon', { configurable: true, value: { FitAddon: FakeFitAddon } });
		for (const path of ['/assets/xterm/xterm.js', '/assets/xterm/addon-fit.js']) {
			const script = document.createElement('script');
			script.src = path;
			script.dataset.loaded = 'true';
			document.head.append(script);
		}
		vi.stubGlobal('WebSocket', FakeWebSocket);
		vi.stubGlobal(
			'ResizeObserver',
			class {
				observe() {}
				disconnect() {}
			},
		);
		vi.mocked(terminalApi.sessions).mockResolvedValue({ sessions: [] });
		vi.mocked(terminalApi.create).mockResolvedValue({ id: 'session-one', state: 'running' });
		render(<DevTerminal />);
		await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));
		const socket = FakeWebSocket.instances[0];
		socket.readyState = FakeWebSocket.OPEN;
		act(() => socket.onopen?.());
		expect(socket.sent.map((frame) => JSON.parse(frame).type)).not.toContain('attach');
		act(() => socket.onmessage?.({ data: JSON.stringify({ type: 'ready', session: { id: 'session-one' } }) } as MessageEvent));
		const frames = socket.sent.map((frame) => JSON.parse(frame));
		expect(frames.filter((frame) => frame.type === 'attach')).toEqual([{ type: 'attach', cursor: 0 }]);
	});
});
