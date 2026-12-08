import { apiRequest } from './utils';

export type HealthState = { state?: string; [key: string]: unknown };
export type HealthStorage = HealthState & {
	totalBytes?: number | null;
	usedBytes?: number | null;
	freeBytes?: number | null;
	usedPercent?: number | null;
	modelsBytes?: number | null;
	temporaryBytes?: number | null;
};
export type HealthResources = {
	cpuPercent?: number | null;
	systemCpuPercent?: number | null;
	processCpuPercent?: number | null;
	cpuMethod?: string;
	memoryTotalBytes?: number | null;
	memoryAvailableBytes?: number | null;
	memoryUsedBytes?: number | null;
	memoryAvailablePercent?: number | null;
	swapTotalBytes?: number | null;
	swapFreeBytes?: number | null;
	processRssBytes?: number | null;
	storage?: HealthStorage;
	/** Not reported by the current server; rendered only when present. */
	batteryPercent?: number | null;
	temperatureC?: number | null;
	[key: string]: unknown;
};
export type HealthSnapshot = {
	checkedAt?: number;
	overall?: string;
	error?: string;
	application?: { state?: string; uptimeSeconds?: number | null };
	api?: { state?: string; responseTimeMs?: number | null };
	resources?: HealthResources;
	model?: HealthState & { activeModel?: string | null };
	openrouter?: HealthState & { httpStatus?: number };
	database?: HealthState;
	index?: HealthState;
	tunnel?: HealthState & { readyConnections?: number };
	directHosting?: HealthState & { pid?: number | null };
	recentErrors?: Array<{ time?: string; event?: string; type?: unknown }>;
	[key: string]: unknown;
};
export type LiveState = { state?: string; uptimeSeconds?: number };
export type ReadyState = { state?: string; database?: string; error?: string };

export const healthApi = {
	live: () => apiRequest<LiveState>('/api/health/live'),
	ready: () => apiRequest<ReadyState>('/api/health/ready'),
	/** `probe` asks the server to make a real OpenRouter request (legacy "Check OpenRouter"). */
	snapshot: (probe = false) => apiRequest<HealthSnapshot>(`/api/health${probe ? '?probe=1' : ''}`),
	memory: () => apiRequest<Record<string, unknown>>('/api/agentic/metrics/memory'),
};
