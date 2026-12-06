export type ApiFailure = Error & { status?: number; payload?: unknown };
export type ApiRequestOptions = { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; data?: unknown; responseType?: 'json' | 'text' | 'blob'; timeoutMs?: number };

// Ported from legacy ui.html `api()`: errors use `payload.error || body text || Request failed (status)`,
// 204 returns `{}`, and JSON is parsed only when the server says it is JSON. No default timeout:
// legacy requests (uploads, local AI) can legitimately run long, so a timeout is opt-in per call.
export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const response = await fetch(path, {
    method: options.method ?? 'GET',
    credentials: 'same-origin',
    headers: options.data === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: options.data === undefined ? undefined : JSON.stringify(options.data),
    signal: options.timeoutMs === undefined ? undefined : AbortSignal.timeout(options.timeoutMs),
  }).catch((cause: unknown) => {
    const error = new Error(cause instanceof Error && cause.name === 'TimeoutError' ? 'Request timed out.' : 'Network request failed.') as ApiFailure;
    throw error;
  });
  if (!response.ok) {
    let message = await response.text();
    let payload: unknown = null;
    try {
      payload = JSON.parse(message) as unknown;
      const reported = payload && typeof payload === 'object' ? (payload as Record<string, unknown>).error : undefined;
      if (reported) message = String(reported);
    } catch { /* plain-text error body */ }
    const error = new Error(message || `Request failed (${response.status})`) as ApiFailure;
    error.status = response.status;
    error.payload = payload;
    if (response.status === 401) window.dispatchEvent(new CustomEvent('myforever:auth-required'));
    throw error;
  }
  if (response.status === 204) return {} as T;
  if (options.responseType === 'blob') return await response.blob() as T;
  if (options.responseType === 'text') return await response.text() as T;
  const type = response.headers.get('Content-Type') ?? '';
  if (type.includes('json')) return await response.json() as T;
  return await response.text() as T;
}
