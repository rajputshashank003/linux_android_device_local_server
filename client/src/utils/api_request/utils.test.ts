import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, type ApiFailure } from './utils';

function respond(status: number, body: string, type = 'application/json') {
	const fetchMock = vi.fn().mockResolvedValue(new Response(status === 204 ? null : body, { status, headers: { 'Content-Type': type } }));
	vi.stubGlobal('fetch', fetchMock);
	return fetchMock;
}
async function failure(promise: Promise<unknown>): Promise<ApiFailure> {
	try {
		await promise;
	} catch (error) {
		return error as ApiFailure;
	}
	throw new Error('expected a rejection');
}

describe('apiRequest', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('parses JSON responses and sends JSON bodies same-origin', async () => {
		const fetchMock = respond(200, '{"ok":true}');
		await expect(apiRequest('/api/x', { method: 'PUT', data: { a: 1 } })).resolves.toEqual({ ok: true });
		const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(init).toMatchObject({
			method: 'PUT',
			credentials: 'same-origin',
			body: '{"a":1}',
			headers: { 'Content-Type': 'application/json' },
		});
		expect(init.signal).toBeUndefined();
	});

	it('returns {} for 204 and text for non-JSON content', async () => {
		respond(204, '');
		await expect(apiRequest('/api/x')).resolves.toEqual({});
		respond(200, 'plain', 'text/plain');
		await expect(apiRequest('/api/x')).resolves.toBe('plain');
	});

	it('uses payload.error, then body text, then a status message (legacy api())', async () => {
		respond(400, '{"error":"Bad path"}');
		const withError = await failure(apiRequest('/api/x'));
		expect(withError.message).toBe('Bad path');
		expect(withError.status).toBe(400);
		expect(withError.payload).toEqual({ error: 'Bad path' });
		respond(500, '{"detail":"x"}');
		expect((await failure(apiRequest('/api/x'))).message).toBe('{"detail":"x"}');
		respond(405, 'Method not allowed', 'text/plain');
		expect((await failure(apiRequest('/api/x'))).message).toBe('Method not allowed');
		respond(500, '', 'text/plain');
		expect((await failure(apiRequest('/api/x'))).message).toBe('Request failed (500)');
	});

	it('regression: proxy and tunnel error pages never become the message', async () => {
		const page = '<!DOCTYPE html><html><head><title>Cloudflare Tunnel error</title></head><body>Error 1033</body></html>';
		respond(530, page, 'text/html; charset=UTF-8');
		const tunnel = await failure(apiRequest('/api/x'));
		expect(tunnel.message).toBe('The server can’t be reached right now. Retrying…');
		expect(tunnel.status).toBe(530);
		expect(tunnel.payload).toEqual({ body: page });
		respond(524, page, 'text/html');
		expect((await failure(apiRequest('/api/x'))).message).toBe('The server took too long to answer.');
		respond(502, 'Bad gateway', 'text/plain');
		expect((await failure(apiRequest('/api/x'))).message).toBe('The server can’t be reached right now. Retrying…');
		respond(500, '<html><body>Internal Server Error</body></html>', 'text/plain');
		expect((await failure(apiRequest('/api/x'))).message).toBe('Request failed (500)');
		respond(400, 'x'.repeat(400), 'text/plain');
		expect((await failure(apiRequest('/api/x'))).message).toBe('Request failed (400)');
		respond(503, '{"error":"Local model is loading."}');
		expect((await failure(apiRequest('/api/x'))).message).toBe('Local model is loading.');
	});

	it('times out GET requests by default, but not writes, downloads or opted-out calls', async () => {
		const fetchMock = vi
			.fn()
			.mockImplementation(() => Promise.resolve(new Response('{}', { headers: { 'Content-Type': 'application/json' } })));
		vi.stubGlobal('fetch', fetchMock);
		await apiRequest('/api/x');
		expect((fetchMock.mock.calls[0] as [string, RequestInit])[1].signal).toBeInstanceOf(AbortSignal);
		await apiRequest('/api/x', { method: 'POST', data: {} });
		expect((fetchMock.mock.calls[1] as [string, RequestInit])[1].signal).toBeUndefined();
		await apiRequest('/api/x', { responseType: 'blob' });
		expect((fetchMock.mock.calls[2] as [string, RequestInit])[1].signal).toBeUndefined();
		await apiRequest('/api/x', { timeoutMs: 0 });
		expect((fetchMock.mock.calls[3] as [string, RequestInit])[1].signal).toBeUndefined();
	});

	it('announces 401 so the shell can ask for login', async () => {
		const listener = vi.fn();
		window.addEventListener('myforever:auth-required', listener);
		respond(401, 'Unauthorized', 'text/plain');
		expect((await failure(apiRequest('/api/x'))).status).toBe(401);
		expect(listener).toHaveBeenCalledTimes(1);
		window.removeEventListener('myforever:auth-required', listener);
	});

	it('reports network failures and opt-in timeouts', async () => {
		vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
		const offline = await failure(apiRequest('/api/x'));
		expect(offline.message).toBe('Network request failed.');
		expect(offline.offline).toBe(true);
		const timeout = Object.assign(new Error('t'), { name: 'TimeoutError' });
		const fetchMock = vi.fn().mockRejectedValue(timeout);
		vi.stubGlobal('fetch', fetchMock);
		expect((await failure(apiRequest('/api/x', { timeoutMs: 5 }))).message).toBe('Request timed out.');
		expect((fetchMock.mock.calls[0] as [string, RequestInit])[1].signal).toBeInstanceOf(AbortSignal);
	});
});
