import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, type ApiFailure } from './utils';

function respond(status: number, body: string, type = 'application/json') {
  const fetchMock = vi.fn().mockResolvedValue(new Response(status === 204 ? null : body, { status, headers: { 'Content-Type': type } }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
async function failure(promise: Promise<unknown>): Promise<ApiFailure> {
  try { await promise; } catch (error) { return error as ApiFailure; }
  throw new Error('expected a rejection');
}

describe('apiRequest', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('parses JSON responses and sends JSON bodies same-origin', async () => {
    const fetchMock = respond(200, '{"ok":true}');
    await expect(apiRequest('/api/x', { method: 'PUT', data: { a: 1 } })).resolves.toEqual({ ok: true });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init).toMatchObject({ method: 'PUT', credentials: 'same-origin', body: '{"a":1}', headers: { 'Content-Type': 'application/json' } });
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
    respond(502, 'Gateway down', 'text/plain');
    expect((await failure(apiRequest('/api/x'))).message).toBe('Gateway down');
    respond(503, '', 'text/plain');
    expect((await failure(apiRequest('/api/x'))).message).toBe('Request failed (503)');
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
    expect((await failure(apiRequest('/api/x'))).message).toBe('Network request failed.');
    const timeout = Object.assign(new Error('t'), { name: 'TimeoutError' });
    const fetchMock = vi.fn().mockRejectedValue(timeout);
    vi.stubGlobal('fetch', fetchMock);
    expect((await failure(apiRequest('/api/x', { timeoutMs: 5 }))).message).toBe('Request timed out.');
    expect((fetchMock.mock.calls[0] as [string, RequestInit])[1].signal).toBeInstanceOf(AbortSignal);
  });
});
