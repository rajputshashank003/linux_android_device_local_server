import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	BUSY_RETRY_MS,
	HANDSHAKE_TIMEOUT_MS,
	MAX_BUSY_ATTEMPTS,
	MAX_HANDSHAKE_FAILURES,
	TAKEN_OVER_CODE,
	TerminalConnection,
	type ConnectionStatus,
} from './connection';
import { HEARTBEAT_INTERVAL_MS, REAUTH_INTERVAL_MS } from './keepalive';
import { ACK_MIN_BYTES, closeMessage } from './protocol';
import { INPUT_CHUNK_BYTES, utf8Length } from './helpers';

class FakeSocket {
	static all: FakeSocket[] = [];
	readyState = 0;
	binaryType = '';
	sent: Array<Record<string, unknown>> = [];
	closed = false;
	onopen: (() => void) | null = null;
	onmessage: ((event: { data: unknown }) => void) | null = null;
	onclose: ((event: { code: number }) => void) | null = null;
	onerror: (() => void) | null = null;
	constructor(public protocols: string[]) {
		FakeSocket.all.push(this);
	}
	send(value: string) {
		this.sent.push(JSON.parse(value) as Record<string, unknown>);
	}
	close() {
		this.closed = true;
		this.readyState = 3;
	}
	frames(type: string) {
		return this.sent.filter((frame) => frame.type === type);
	}
	json(value: unknown) {
		this.onmessage?.({ data: JSON.stringify(value) });
	}
	output(end: number, text: string) {
		const body = new TextEncoder().encode(text);
		const bytes = new Uint8Array(8 + body.length);
		new DataView(bytes.buffer).setBigUint64(0, BigInt(end), false);
		bytes.set(body, 8);
		this.onmessage?.({ data: bytes.buffer });
	}
	/** Server `ready` → (client attach) → `attached`. `flow`: the server confirms flow control. */
	attach(sequence = 0, flow = false) {
		this.readyState = 1;
		this.json({ type: 'ready', session: { sequence } });
		this.json({ type: 'attached', sequence, session: { cwd: '/home' }, ...(flow ? { flow: true } : {}) });
	}
	serverClose(code = 1006) {
		this.readyState = 3;
		this.onclose?.({ code });
	}
}

type ApiError = Error & { status?: number };
const failure = (status: number): ApiError => Object.assign(new Error(`HTTP ${status}`), { status });

const setup = (extra: { isHidden?: () => boolean; isOnline?: () => boolean } = {}) => {
	const statuses: ConnectionStatus[] = [];
	const events = {
		onStatus: vi.fn((s: ConnectionStatus) => statuses.push(s)),
		onOutput: vi.fn(),
		onReset: vi.fn(),
		onSession: vi.fn(),
		onNotice: vi.fn(),
	};
	const ticket = vi.fn(async () => ({ ticket: 't'.repeat(43) }));
	const connection = new TerminalConnection(events, {
		ticket,
		createSocket: (protocols) => new FakeSocket(protocols) as unknown as WebSocket,
		random: () => 0,
		...extra,
	});
	return { connection, events, ticket, statuses, last: () => FakeSocket.all[FakeSocket.all.length - 1] };
};
const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
	vi.useFakeTimers();
	FakeSocket.all = [];
});
afterEach(() => vi.useRealTimers());

describe('TerminalConnection handshake', () => {
	it('sends exactly one attach frame, only after ready, with the subprotocol ticket', async () => {
		const { connection, last } = setup();
		connection.open('A');
		await flush();
		const socket = last();
		expect(socket.protocols[0]).toBe('myforever-dev-v1');
		expect(socket.protocols[1]).toMatch(/^ticket\./);
		expect(socket.frames('attach')).toHaveLength(0);
		socket.readyState = 1;
		socket.json({ type: 'ready', session: { sequence: 0 } });
		socket.json({ type: 'ready', session: { sequence: 0 } });
		expect(socket.frames('attach')).toEqual([{ type: 'attach', cursor: 0, flow: true, renew: true }]);
	});

	it('drops a socket that never attaches within 20 s and reconnects', async () => {
		const { connection, last } = setup();
		connection.open('A');
		await flush();
		const first = last();
		await vi.advanceTimersByTimeAsync(HANDSHAKE_TIMEOUT_MS);
		expect(first.closed).toBe(true);
		await vi.advanceTimersByTimeAsync(2000);
		expect(FakeSocket.all).toHaveLength(2);
	});
});

describe('replay cursor (regression: shared cursor key caused an endless reconnect loop)', () => {
	it('keeps the cursor per session: switching sessions attaches the new one at 0', async () => {
		const { connection, events, last } = setup();
		connection.open('A');
		await flush();
		last().attach(0);
		last().output(500, 'hello');
		expect(connection.renderedSequence).toBe(500);
		connection.open('B');
		await flush();
		last().readyState = 1;
		last().json({ type: 'ready', session: { sequence: 0 } });
		expect(last().frames('attach')).toEqual([{ type: 'attach', cursor: 0, flow: true, renew: true }]);
		expect(events.onReset).toHaveBeenCalledTimes(2);
	});

	it('resumes the same session from its cursor after a network blip', async () => {
		const { connection, events, last } = setup();
		connection.open('A');
		await flush();
		last().attach(0);
		last().output(120, 'output');
		last().serverClose(1006);
		await vi.advanceTimersByTimeAsync(1000);
		last().readyState = 1;
		last().json({ type: 'ready', session: { sequence: 150 } });
		expect(last().frames('attach')).toEqual([{ type: 'attach', cursor: 120, flow: true, renew: true }]);
		expect(events.onReset).toHaveBeenCalledTimes(1); // only the initial open
	});

	it('clears the screen before a trimmed replay when the server reports missed output', async () => {
		const { connection, events, last } = setup();
		connection.open('A');
		await flush();
		last().attach(0);
		last().output(120, 'old output');
		events.onReset.mockClear();
		last().json({ type: 'notice', reset: true, message: 'Reconnected. Showing the most recent output.' });
		expect(events.onReset).toHaveBeenCalledTimes(1);
		expect(events.onNotice).toHaveBeenCalledWith('Reconnected. Showing the most recent output.');
		last().json({ type: 'notice', message: 'Plain notice' });
		last().json({ type: 'error', reset: true, message: 'Input failed' });
		expect(events.onReset).toHaveBeenCalledTimes(1); // only a notice with reset: true clears the screen
	});

	it('falls back once to a full replay when the server rejects the cursor', async () => {
		const { connection, events, last } = setup();
		connection.open('A');
		await flush();
		last().attach(0);
		last().output(900, 'x');
		last().serverClose();
		await vi.advanceTimersByTimeAsync(1000);
		last().readyState = 1;
		last().json({ type: 'ready', session: {} }); // unknown sequence: client tries 900
		expect(last().frames('attach')).toEqual([{ type: 'attach', cursor: 900, flow: true, renew: true }]);
		last().serverClose(1002); // "Invalid cursor"
		await vi.advanceTimersByTimeAsync(2000);
		last().readyState = 1;
		last().json({ type: 'ready', session: {} });
		expect(last().frames('attach')).toEqual([{ type: 'attach', cursor: 0, flow: true, renew: true }]);
		expect(events.onReset).toHaveBeenCalledTimes(2);
		last().json({ type: 'attached', sequence: 40 });
		expect(connection.currentStatus).toBe('connected');
	});

	it('uses a full replay when the server sequence is behind the rendered cursor', async () => {
		const { connection, last } = setup();
		connection.open('A');
		await flush();
		last().attach(0);
		last().output(700, 'x');
		last().serverClose();
		await vi.advanceTimersByTimeAsync(1000);
		last().readyState = 1;
		last().json({ type: 'ready', session: { sequence: 10 } });
		expect(last().frames('attach')).toEqual([{ type: 'attach', cursor: 0, flow: true, renew: true }]);
	});

	it('stops after repeated pre-attach failures instead of looping forever', async () => {
		const { connection, last } = setup();
		connection.open('A');
		for (let index = 0; index < MAX_HANDSHAKE_FAILURES; index++) {
			await vi.advanceTimersByTimeAsync(31000);
			last().serverClose();
		}
		expect(connection.currentStatus).toBe('error');
		const count = FakeSocket.all.length;
		await vi.advanceTimersByTimeAsync(120000);
		expect(FakeSocket.all).toHaveLength(count);
		connection.retry();
		await flush();
		expect(FakeSocket.all).toHaveLength(count + 1);
	});
});

describe('single connection invariant (regression: second socket → 409 busy loop)', () => {
	it('neutralises the old socket so its late close does not reconnect', async () => {
		const { connection, last } = setup();
		connection.open('A');
		await flush();
		const first = last();
		first.attach(0);
		connection.retry();
		await flush();
		expect(first.closed).toBe(true);
		expect(first.onclose).toBeNull();
		expect(FakeSocket.all).toHaveLength(2);
		first.onclose?.({ code: 1006 }); // nulled: nothing to call
		last().attach(0);
		await vi.advanceTimersByTimeAsync(30000);
		expect(FakeSocket.all).toHaveLength(2);
		expect(connection.currentStatus).toBe('connected');
	});

	it('stale sockets do not change state after close (terminate)', async () => {
		const { connection, events, last } = setup();
		connection.open('A');
		await flush();
		const socket = last();
		socket.attach(0);
		const handlers = { close: socket.onclose, message: socket.onmessage };
		connection.close();
		const calls = events.onStatus.mock.calls.length;
		handlers.close?.({ code: 1006 });
		handlers.message?.({ data: JSON.stringify({ type: 'attached', sequence: 1 }) });
		await vi.advanceTimersByTimeAsync(60000);
		expect(events.onStatus.mock.calls.length).toBe(calls);
		expect(connection.currentStatus).toBe('idle');
		expect(FakeSocket.all).toHaveLength(1);
	});

	it('retries a busy (409) session a bounded number of times, then shows busy', async () => {
		const { connection, ticket } = setup();
		ticket.mockRejectedValue(failure(409));
		connection.open('A');
		await vi.advanceTimersByTimeAsync(BUSY_RETRY_MS * (MAX_BUSY_ATTEMPTS + 2));
		expect(ticket).toHaveBeenCalledTimes(MAX_BUSY_ATTEMPTS);
		expect(connection.currentStatus).toBe('busy');
		expect(FakeSocket.all).toHaveLength(0);
	});

	it('reports ended for a deleted session and sign-in for 401 without retrying', async () => {
		const { connection, ticket } = setup();
		ticket.mockRejectedValueOnce(failure(404));
		connection.open('A');
		await flush();
		expect(connection.currentStatus).toBe('ended');
		ticket.mockRejectedValueOnce(failure(401));
		connection.open('B');
		await vi.advanceTimersByTimeAsync(60000);
		expect(connection.currentStatus).toBe('auth');
		expect(ticket).toHaveBeenCalledTimes(2);
	});

	it('uses capped exponential backoff for network failures', async () => {
		const { connection, ticket } = setup();
		ticket.mockRejectedValue(new Error('Network request failed.'));
		connection.open('A');
		await flush();
		expect(ticket).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(749);
		expect(ticket).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(ticket).toHaveBeenCalledTimes(2);
		expect(connection.currentStatus).toBe('reconnecting');
	});
});

describe('keepalive (regression: server closed every 6 minutes)', () => {
	it('sends heartbeats and renews the auth lease before it expires', async () => {
		const { connection, ticket, last } = setup();
		connection.open('A');
		await flush();
		const socket = last();
		socket.attach(0);
		await vi.advanceTimersByTimeAsync(15000);
		expect(socket.frames('heartbeat')).toHaveLength(1);
		for (let elapsed = 15000; elapsed < REAUTH_INTERVAL_MS; elapsed += 5000) {
			socket.json({ type: 'state', session: {} }); // the server sends state every 2 s
			await vi.advanceTimersByTimeAsync(5000);
		}
		expect(ticket).toHaveBeenLastCalledWith('A', 'reauth');
		expect(socket.frames('reauth')).toHaveLength(1);
		expect(socket.closed).toBe(false);
		expect(connection.currentStatus).toBe('connected');
	});

	it('reconnects when heartbeats go unanswered', async () => {
		const { connection, last } = setup();
		connection.open('A');
		await flush();
		const socket = last();
		socket.attach(0);
		await vi.advanceTimersByTimeAsync(75000);
		expect(socket.closed).toBe(true);
		expect(connection.currentStatus).toBe('reconnecting');
	});

	it('reconnects immediately when the server closes for an expired lease (1008)', async () => {
		const { connection, last } = setup();
		connection.open('A');
		await flush();
		last().attach(0);
		last().serverClose(1008);
		await flush();
		expect(FakeSocket.all).toHaveLength(2);
	});

	it('probes on resume and reconnects when the socket is silently dead', async () => {
		const { connection, last } = setup();
		connection.open('A');
		await flush();
		const socket = last();
		socket.attach(0);
		await vi.advanceTimersByTimeAsync(100);
		connection.resume();
		expect(socket.frames('heartbeat')).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(6000);
		expect(socket.closed).toBe(true);
		await vi.advanceTimersByTimeAsync(1000);
		expect(FakeSocket.all).toHaveLength(2);
	});
});

describe('input', () => {
	it('splits large input into ordered UTF-8-safe chunks within the limit', async () => {
		const { connection, last } = setup();
		connection.open('A');
		await flush();
		last().attach(0);
		const text = '😀é'.repeat(20000) + 'end';
		expect(connection.send(text)).toBe(true);
		const chunks = last()
			.frames('input')
			.map((frame) => String(frame.data));
		expect(chunks.length).toBeGreaterThan(1);
		expect(chunks.join('')).toBe(text);
		for (const chunk of chunks) expect(utf8Length(chunk)).toBeLessThanOrEqual(INPUT_CHUNK_BYTES);
	});

	it('queues input typed while reconnecting (even a large paste) and sends it after attach', async () => {
		const { connection, last } = setup();
		connection.open('A');
		await flush();
		last().attach(0);
		last().serverClose();
		const big = 'x'.repeat(200 * 1024);
		expect(connection.send('ls\r')).toBe(true);
		expect(connection.send(big)).toBe(true);
		await vi.advanceTimersByTimeAsync(1000);
		last().attach(0);
		const sent = last()
			.frames('input')
			.map((frame) => String(frame.data))
			.join('');
		expect(sent).toBe(`ls\r${big}`);
	});

	it('de-duplicates resize frames and forces one after attach', async () => {
		const { connection, last } = setup();
		connection.resize(80, 24);
		connection.open('A');
		await flush();
		last().attach(0);
		connection.resize(80, 24);
		connection.resize(100, 30);
		expect(last().frames('resize')).toEqual([
			{ type: 'resize', cols: 80, rows: 24 },
			{ type: 'resize', cols: 100, rows: 30 },
		]);
	});
});

describe('take over (a shell open in another tab)', () => {
	it('offers busy at once, keeps retrying quietly, and takes over with a takeover ticket', async () => {
		const { connection, ticket, statuses, last } = setup();
		ticket.mockRejectedValue(failure(409));
		connection.open('A');
		await flush();
		expect(connection.currentStatus).toBe('busy');
		await vi.advanceTimersByTimeAsync(BUSY_RETRY_MS * 3);
		expect(ticket.mock.calls.length).toBeGreaterThan(1);
		expect(statuses.slice(statuses.indexOf('busy'))).toEqual(statuses.slice(statuses.indexOf('busy')).map(() => 'busy'));
		ticket.mockResolvedValue({ ticket: 't'.repeat(43) });
		connection.takeOver();
		await flush();
		expect(ticket).toHaveBeenLastCalledWith('A', 'takeover');
		last().attach(0);
		expect(connection.currentStatus).toBe('connected');
	});

	it('stops on a takeover close (4004) instead of fighting back, until the user takes it back', async () => {
		const { connection, ticket, last } = setup();
		connection.open('A');
		await flush();
		last().attach(0);
		last().serverClose(TAKEN_OVER_CODE);
		expect(connection.currentStatus).toBe('taken');
		expect(connection.send('ls\r')).toBe(false);
		connection.resume();
		await vi.advanceTimersByTimeAsync(120000);
		expect(FakeSocket.all).toHaveLength(1);
		connection.takeOver();
		await flush();
		expect(FakeSocket.all).toHaveLength(2);
		expect(ticket).toHaveBeenLastCalledWith('A', 'takeover');
		last().attach(0);
		// A later ordinary reconnect uses a normal connect ticket again.
		last().serverClose(1006);
		await vi.advanceTimersByTimeAsync(2000);
		expect(ticket).toHaveBeenLastCalledWith('A', 'connect');
	});

	it('parks scheduled reconnects while the page is hidden and resumes at once when visible', async () => {
		let hidden = false;
		const { connection, last } = setup({ isHidden: () => hidden });
		connection.open('A');
		await flush();
		last().attach(0);
		hidden = true;
		last().serverClose(1006);
		await vi.advanceTimersByTimeAsync(120000);
		expect(FakeSocket.all).toHaveLength(1);
		expect(connection.currentStatus).toBe('reconnecting');
		hidden = false;
		connection.resume();
		await flush();
		expect(FakeSocket.all).toHaveLength(2);
	});

	it('parks while offline and shows the offline state', async () => {
		let online = true;
		const { connection, last } = setup({ isOnline: () => online });
		connection.open('A');
		await flush();
		last().attach(0);
		online = false;
		last().serverClose(1006);
		expect(connection.currentStatus).toBe('offline');
		await vi.advanceTimersByTimeAsync(120000);
		expect(FakeSocket.all).toHaveLength(1);
		online = true;
		connection.resume();
		await flush();
		expect(FakeSocket.all).toHaveLength(2);
	});
});

describe('flow control acknowledgements', () => {
	it('acknowledges processed output in steps once the server confirmed flow control', async () => {
		const { connection, events, last } = setup();
		connection.open('A');
		await flush();
		const socket = last();
		socket.attach(0, true);
		socket.output(ACK_MIN_BYTES - 1, 'x');
		expect(events.onOutput).toHaveBeenLastCalledWith(expect.any(Uint8Array), ACK_MIN_BYTES - 1);
		connection.acknowledge(ACK_MIN_BYTES - 1); // below the step: not worth a message
		expect(socket.frames('ack')).toEqual([]);
		socket.output(ACK_MIN_BYTES + 10, 'y');
		connection.acknowledge(ACK_MIN_BYTES + 10);
		expect(socket.frames('ack')).toEqual([{ type: 'ack', sequence: ACK_MIN_BYTES + 10 }]);
		connection.acknowledge(10 * ACK_MIN_BYTES); // beyond what was received: never acknowledged
		expect(socket.frames('ack')).toHaveLength(1);
	});

	it('never sends acks to a server that did not confirm flow control (it would close the socket)', async () => {
		const { connection, last } = setup();
		connection.open('A');
		await flush();
		const socket = last();
		socket.attach(0);
		socket.output(4 * ACK_MIN_BYTES, 'z');
		connection.acknowledge(4 * ACK_MIN_BYTES);
		expect(socket.frames('ack')).toEqual([]);
	});

	it('starts counting again on each new socket', async () => {
		const { connection, last } = setup();
		connection.open('A');
		await flush();
		last().attach(0, true);
		last().output(2 * ACK_MIN_BYTES, 'a');
		connection.acknowledge(2 * ACK_MIN_BYTES);
		last().serverClose(1006);
		await vi.advanceTimersByTimeAsync(5000);
		const second = last();
		second.attach(2 * ACK_MIN_BYTES, true);
		connection.acknowledge(2 * ACK_MIN_BYTES); // already covered by the new attach cursor
		expect(second.frames('ack')).toEqual([]);
	});
});

describe('auth lease renewal (regression: the server closed working terminals with 1008)', () => {
	it('renews at once when the server asks for it', async () => {
		const { connection, ticket, last } = setup();
		connection.open('A');
		await flush();
		const socket = last();
		socket.attach(0);
		socket.json({ type: 'renew' });
		socket.json({ type: 'renew' }); // a second hint while the renewal is in flight does not start another
		await flush();
		expect(ticket).toHaveBeenLastCalledWith('A', 'reauth');
		expect(ticket.mock.calls.filter((call) => (call as unknown[])[1] === 'reauth')).toHaveLength(1);
		expect(socket.frames('reauth')).toHaveLength(1);
	});

	it('renews on the next heartbeat when the renewal timer was missed (Android pauses timers)', async () => {
		const { connection, ticket, last } = setup();
		connection.open('A');
		await flush();
		const socket = last();
		socket.attach(0);
		// The renewal timer was missed (the clock moved on, no timer ran) while the socket stayed alive.
		vi.setSystemTime(Date.now() + REAUTH_INTERVAL_MS + 1000);
		socket.json({ type: 'state', session: {} });
		await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS);
		expect(ticket).toHaveBeenLastCalledWith('A', 'reauth');
		expect(socket.frames('reauth').length).toBeGreaterThanOrEqual(1);
	});

	it('renews when the page comes back if the lease is due', async () => {
		const { connection, ticket, last } = setup();
		connection.open('A');
		await flush();
		const socket = last();
		socket.attach(0);
		vi.setSystemTime(Date.now() + REAUTH_INTERVAL_MS + 1000);
		connection.resume();
		await flush();
		expect(ticket).toHaveBeenLastCalledWith('A', 'reauth');
	});

	it('explains why a socket ended in the reconnect message', () => {
		expect(closeMessage(1006)).toMatch(/network connection dropped/);
		expect(closeMessage(4002)).toMatch(/went quiet/);
		expect(closeMessage(undefined)).toMatch(/shell keeps running/);
	});
});

describe('acknowledgements are never lost (regression: output stayed paused after a reconnect)', () => {
	it('keeps output processed before `attached` and acknowledges it on the next state message', async () => {
		const { connection, last } = setup();
		connection.open('A');
		await flush();
		const socket = last();
		socket.readyState = 1;
		socket.json({ type: 'ready', session: { sequence: 0 } });
		socket.output(4 * ACK_MIN_BYTES, 'replay');
		connection.acknowledge(4 * ACK_MIN_BYTES); // xterm finished the replay before `attached` arrived
		expect(socket.frames('ack')).toEqual([]);
		socket.json({ type: 'attached', sequence: 4 * ACK_MIN_BYTES, session: { cwd: '/home' }, flow: true });
		// No more output arrives, so no write callback would ever ack again; the state message settles it.
		socket.json({ type: 'state', session: {} });
		expect(socket.frames('ack')).toEqual([{ type: 'ack', sequence: 4 * ACK_MIN_BYTES }]);
		socket.json({ type: 'state', session: {} }); // nothing new: no duplicate ack
		expect(socket.frames('ack')).toHaveLength(1);
	});
});
