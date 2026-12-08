import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readStorage, removeStorage, writeStorage } from '../../../../utils/storage';
import ChatSection from './ChatSection';

class FakeSocket {
	static instances: FakeSocket[] = [];
	static OPEN = 1;
	readyState = 0;
	sent: string[] = [];
	onopen: (() => void) | null = null;
	onmessage: ((event: { data: string }) => void) | null = null;
	onclose: (() => void) | null = null;
	constructor(public url: string) {
		FakeSocket.instances.push(this);
	}
	send(data: string) {
		this.sent.push(data);
	}
	close() {
		this.readyState = 3;
		this.onclose?.();
	}
	open() {
		this.readyState = 1;
		this.onopen?.();
	}
	receive(data: unknown) {
		this.onmessage?.({ data: JSON.stringify(data) });
	}
}

describe('ChatSection', () => {
	beforeEach(() => {
		FakeSocket.instances = [];
		vi.stubGlobal('WebSocket', FakeSocket);
		removeStorage('myforever-chat-name');
	});
	afterEach(() => vi.unstubAllGlobals());

	it('validates the name and does not connect while typing (regression: reconnect per keystroke)', async () => {
		render(<ChatSection />);
		await userEvent.type(screen.getByLabelText('Display name'), 'A');
		await userEvent.click(screen.getByRole('button', { name: 'Join chat' }));
		expect(screen.getByRole('alert')).toHaveTextContent('2–24');
		await userEvent.type(screen.getByLabelText('Display name'), 'lex');
		expect(FakeSocket.instances).toHaveLength(0);
		await userEvent.click(screen.getByRole('button', { name: 'Join chat' }));
		expect(FakeSocket.instances).toHaveLength(1);
		expect(readStorage('myforever-chat-name')).toBe('Alex');
	});

	it('shows server history from init.history, presence and sends join (regression)', async () => {
		writeStorage('myforever-chat-name', 'Alex');
		render(<ChatSection />);
		await userEvent.click(screen.getByRole('button', { name: 'Join chat' }));
		const ws = FakeSocket.instances[0];
		act(() => {
			ws.open();
			ws.receive({ type: 'init', online: 3, history: [{ id: '1', name: 'Sam', text: 'earlier hello', time: '2026-12-08T10:00:00Z' }] });
		});
		expect(JSON.parse(ws.sent[0])).toEqual({ type: 'join', username: 'Alex' });
		expect(screen.getByText('earlier hello')).toBeInTheDocument();
		expect(screen.getByText('3 online')).toBeInTheDocument();
		act(() => ws.receive({ type: 'presence', online: 4 }));
		expect(screen.getByText('4 online')).toBeInTheDocument();
	});

	it('sends with Enter and keeps one socket while typing messages', async () => {
		writeStorage('myforever-chat-name', 'Alex');
		render(<ChatSection />);
		await userEvent.click(screen.getByRole('button', { name: 'Join chat' }));
		const ws = FakeSocket.instances[0];
		act(() => ws.open());
		await userEvent.type(screen.getByLabelText('Message'), 'hi there{Enter}');
		expect(JSON.parse(ws.sent[1])).toEqual({ type: 'message', text: 'hi there' });
		expect(FakeSocket.instances).toHaveLength(1);
		expect(screen.getByLabelText('Message')).toHaveValue('');
	});
});
