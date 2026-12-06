export type ApiFailure = Error & { status?: number; payload?: unknown };
export type ApiRequestOptions = { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; data?: unknown; responseType?: 'json' | 'text' | 'blob'; timeoutMs?: number };

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const response = await fetch(path, {
    method: options.method ?? 'GET',
    credentials: 'same-origin',
    headers: options.data === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: options.data === undefined ? undefined : JSON.stringify(options.data),
    signal: AbortSignal.timeout(options.timeoutMs ?? 30_000),
  }).catch((cause: unknown) => {
    const error = new Error(cause instanceof Error && cause.name === 'TimeoutError' ? 'Request timed out.' : 'Network request failed.') as ApiFailure;
    throw error;
  });
  const raw = options.responseType === 'blob' ? await response.blob() : await response.text();
  let payload: unknown = raw;
  if (typeof raw === 'string' && options.responseType !== 'text' && options.responseType !== 'blob' && raw) {
    try { payload = JSON.parse(raw) as unknown; } catch { payload = raw; }
  }
  if (!response.ok) {
    const record = payload && typeof payload === 'object' ? payload as Record<string, unknown> : undefined;
    const message = typeof record?.error === 'string' ? record.error : typeof payload === 'string' && payload ? payload : `Request failed (${response.status})`;
    const error = new Error(message) as ApiFailure;
    error.status = response.status;
    error.payload = payload;
    if (response.status === 401) window.dispatchEvent(new CustomEvent('myforever:auth-required'));
    throw error;
  }
  if (response.status === 204 || raw === '') return {} as T;
  return payload as T;
}
