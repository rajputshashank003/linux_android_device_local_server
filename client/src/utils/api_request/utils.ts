import { report_success, report_unreachable, UNREACHABLE_STATUSES } from '../connection_state';

export type ApiFailure = Error & { status?: number; payload?: unknown; offline?: boolean };
export type ApiRequestOptions = {
	method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
	data?: unknown;
	body?: BodyInit | null;
	headers?: HeadersInit;
	responseType?: 'json' | 'text' | 'blob';
	/** Abort after this many ms. GET JSON/text requests default to DEFAULT_GET_TIMEOUT_MS; 0 turns the timeout off. */
	timeoutMs?: number;
};

/** A hung GET (a stalled tunnel, a sleeping server) must fail instead of freezing a panel until the proxy gives up. */
export const DEFAULT_GET_TIMEOUT_MS = 15_000;
const UNREACHABLE = 'The server can’t be reached right now. Retrying…';
const PROXY_MESSAGES: Record<number, string> = {
	502: UNREACHABLE,
	503: 'The server is busy or restarting. Retrying…',
	504: 'The server took too long to answer.',
	520: UNREACHABLE,
	521: UNREACHABLE,
	522: UNREACHABLE,
	523: UNREACHABLE,
	524: 'The server took too long to answer.',
	530: UNREACHABLE,
};
const MAX_PLAIN_MESSAGE = 300;

/** True for bodies that are pages, not messages: proxy and tunnel error pages must never reach the screen. */
const is_markup = (body: string, type: string): boolean => type.includes('html') || /^\s*</.test(body);

/**
 * The message to show for a failed response. Order (ported from legacy ui.html `api()`): JSON `error`, then a short
 * plain-text body, then a fixed message for proxy/tunnel statuses, then `Request failed (status)`.
 */
export const failure_message = (status: number, body: string, type: string, payload: unknown): string => {
	const reported = payload && typeof payload === 'object' ? (payload as Record<string, unknown>).error : undefined;
	if (reported) return String(reported);
	const text = body.trim();
	if (payload === null && text && !is_markup(text, type) && text.length <= MAX_PLAIN_MESSAGE && !(status in PROXY_MESSAGES)) return text;
	if (payload !== null && text && !(status in PROXY_MESSAGES)) return text.slice(0, MAX_PLAIN_MESSAGE);
	return PROXY_MESSAGES[status] ?? `Request failed (${status})`;
};

const request_signal = (options: ApiRequestOptions, method: string): AbortSignal | undefined => {
	const timeout = options.timeoutMs ?? (method === 'GET' && options.responseType !== 'blob' ? DEFAULT_GET_TIMEOUT_MS : undefined);
	return timeout ? AbortSignal.timeout(timeout) : undefined;
};

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
	const method = options.method ?? 'GET';
	const response = await fetch(path, {
		method,
		credentials: 'same-origin',
		headers: options.headers ?? (options.data === undefined ? undefined : { 'Content-Type': 'application/json' }),
		body: options.body ?? (options.data === undefined ? undefined : JSON.stringify(options.data)),
		signal: request_signal(options, method),
	}).catch((cause: unknown) => {
		const timed_out = cause instanceof Error && cause.name === 'TimeoutError';
		const error = new Error(timed_out ? 'Request timed out.' : 'Network request failed.') as ApiFailure;
		error.offline = !timed_out;
		// One slow answer is not an outage: only a failed connection marks the server unreachable.
		if (!timed_out) report_unreachable();
		throw error;
	});
	if (UNREACHABLE_STATUSES.has(response.status) && !(response.headers.get('Content-Type') ?? '').includes('json')) report_unreachable();
	else report_success();
	if (!response.ok) {
		const body = await response.text().catch(() => '');
		let payload: unknown = null;
		try {
			payload = JSON.parse(body) as unknown;
		} catch {
			/* not JSON: plain text or an HTML error page */
		}
		const error = new Error(failure_message(response.status, body, response.headers.get('Content-Type') ?? '', payload)) as ApiFailure;
		error.status = response.status;
		// The raw body stays available for diagnostics, never for display.
		error.payload = payload ?? (body ? { body: body.slice(0, 2000) } : null);
		if (response.status === 401) window.dispatchEvent(new CustomEvent('myforever:auth-required'));
		throw error;
	}
	if (response.status === 204) return {} as T;
	if (options.responseType === 'blob') return (await response.blob()) as T;
	if (options.responseType === 'text') return (await response.text()) as T;
	const type = response.headers.get('Content-Type') ?? '';
	if (type.includes('json')) return (await response.json()) as T;
	return (await response.text()) as T;
}

export type UploadProgress = { loaded: number; total: number };

// XHR is kept inside this boundary solely to retain the legacy per-file upload progress.
export function uploadFile(
	path: string,
	file: File,
	onProgress: (progress: UploadProgress) => void,
	signal?: AbortSignal,
): Promise<{ path: string; size: number }> {
	return new Promise((resolve, reject) => {
		const request = new XMLHttpRequest();
		request.open('PUT', path);
		request.withCredentials = true;
		request.setRequestHeader('Content-Type', 'application/octet-stream');
		request.upload.onprogress = (event) => {
			if (event.lengthComputable) onProgress({ loaded: event.loaded, total: event.total });
		};
		request.onload = () => {
			let payload: unknown = null;
			try {
				payload = request.responseText ? JSON.parse(request.responseText) : {};
			} catch {
				payload = { error: request.responseText };
			}
			if (request.status < 200 || request.status >= 300) {
				const parsed =
					payload && typeof payload === 'object' && !('error' in payload && payload.error === request.responseText) ? payload : null;
				const error = new Error(
					failure_message(request.status, request.responseText, request.getResponseHeader('Content-Type') ?? '', parsed),
				) as ApiFailure;
				error.status = request.status;
				error.payload = payload;
				if (request.status === 401) window.dispatchEvent(new CustomEvent('myforever:auth-required'));
				reject(error);
				return;
			}
			resolve({ path, size: file.size });
		};
		request.onerror = () => reject(new Error('Network request failed.'));
		request.onabort = () => reject(new Error('Upload cancelled.'));
		if (signal) {
			if (signal.aborted) request.abort();
			else signal.addEventListener('abort', () => request.abort(), { once: true });
		}
		request.send(file);
	});
}

export const JOB_POLL_MS = 1500;
/** Local inference is bounded by the server (about 5 minutes); this only stops a client waiting forever. */
export const JOB_MAX_WAIT_MS = 15 * 60_000;
type JobState = { state: 'running' } | { state: 'done'; status: number; result: unknown };
const aborted = (): Error => Object.assign(new Error('The request was cancelled.'), { name: 'AbortError' });

/** Waits `ms`, or rejects with an AbortError as soon as `signal` aborts. */
const wait = (ms: number, signal?: AbortSignal) =>
	new Promise<void>((resolve, reject) => {
		if (signal?.aborted) return reject(aborted());
		const timer = window.setTimeout(() => {
			signal?.removeEventListener('abort', stop);
			resolve();
		}, ms);
		const stop = () => {
			window.clearTimeout(timer);
			reject(aborted());
		};
		signal?.addEventListener('abort', stop, { once: true });
	});

/** Poll failures worth retrying: the server or the tunnel is restarting, slow or rate limiting. */
const transient = (status: number | undefined): boolean => status === undefined || status >= 500 || status === 408 || status === 429;

/**
 * POSTs a slow request as a background job (`async: true`, server jobs.py) and polls until it finishes, so answers
 * that take longer than the proxy's 100 s limit still arrive. A server without job support answers directly, which is
 * returned as is. Polling survives short outages: a failed poll is retried until JOB_MAX_WAIT_MS; any other failed poll
 * (the job is gone, signed out, refused) is thrown. Pass `signal` to stop polling, for example when the page closes:
 * the job itself still finishes on the server.
 */
export async function apiJob<T>(path: string, data: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
	const started = Date.now();
	const reply = await apiRequest<T & { jobId?: string }>(path, { method: 'POST', data: { ...data, async: true } });
	const job_id = reply && typeof reply === 'object' ? reply.jobId : undefined;
	if (!job_id) return reply;
	for (;;) {
		await wait(JOB_POLL_MS, signal);
		let job: JobState | null = null;
		try {
			job = await apiRequest<JobState>(`/api/jobs/${encodeURIComponent(job_id)}`);
		} catch (error) {
			if (!transient((error as ApiFailure).status)) throw error;
		}
		if (job?.state === 'done') {
			if (job.status >= 400) {
				const body = job.result as { error?: string } | null;
				const failure = new Error(body?.error || `Request failed (${job.status})`) as ApiFailure;
				failure.status = job.status;
				failure.payload = body;
				throw failure;
			}
			return job.result as T;
		}
		if (Date.now() - started > JOB_MAX_WAIT_MS) throw new Error('The request took too long. Try again.');
	}
}
