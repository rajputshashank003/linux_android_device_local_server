import { apiRequest } from './utils';

export type LogEvent = { time?: string; event: string; client_ip?: string; details?: Record<string, unknown> };
export type LogComponent = { source: string; lines?: Array<{ source?: string; line: string }> };
export type LogsResponse = {
	events?: LogEvent[];
	components?: LogComponent[];
	limits?: { events?: number; linesPerComponent?: number; rotationMiB?: number; rotatedFiles?: number };
	privacy?: string;
};

/** Server caps the limit at 500; legacy ui.html requests 500. */
export const logsApi = { list: (limit = 500) => apiRequest<LogsResponse>(`/api/logs?limit=${limit}`) };
