import { apiJob, apiRequest } from './utils';
import type { MentionRequest } from '../mentions';

export type AgentProvider = 'openrouter' | 'local';

/** One entry from `/api/agent/files` (agent.py `scan_files`). */
export type AgentFile = {
	path: string;
	name: string;
	folder?: boolean;
	size?: number | null;
	modified?: number;
	tags?: string[];
	indexable?: boolean;
	vision?: boolean;
};

/** `/api/agent/status` (agent.py `status`). */
export type AgentConfig = {
	configured?: boolean;
	models?: Array<{ id: string; label?: string }>;
	pdfExtraction?: boolean;
	dailyLimit?: number;
};

export type LocalModelSpec = {
	id: string;
	name?: string;
	parameters?: string;
	quantization?: string;
	sizeLabel?: string;
	license?: string;
	installed?: boolean;
	loaded?: boolean;
};

export type LocalDownload = { running?: boolean; received?: number; total?: number; model?: string; error?: string; done?: boolean };
export type LocalLoadState = {
	loading?: boolean;
	model?: string | null;
	stage?: string | null;
	startedAt?: number | null;
	message?: string;
};

/** Diagnostics recorded by local_ai.record_load_error and returned with a failed activation. */
export type LoadDiagnostics = {
	model?: string | null;
	name?: string | null;
	message?: string;
	availableMemoryMb?: number | null;
	estimatedMemoryMb?: { low?: number; high?: number } | null;
	minimumAvailableMb?: number | null;
	minimumMemoryMbToLoad?: number | null;
	recommendedAction?: string;
	timestamp?: number;
};

/** `/api/local-ai/status` (local_ai.py `status`). */
export type LocalStatus = {
	engineAvailable?: boolean;
	engineVersion?: string;
	models?: LocalModelSpec[];
	installed?: boolean;
	loaded?: boolean;
	downloading?: boolean;
	download?: LocalDownload;
	activeModel?: string;
	selectedModel?: string;
	availableMemoryMb?: number | null;
	totalMemoryMb?: number | null;
	cpuArchitecture?: string;
	inferenceProcessRssMb?: number | null;
	memoryPressure?: boolean;
	minimumMemoryMbToLoad?: number | null;
	diskFreeMb?: number | null;
	downloadSpaceOk?: boolean;
	inferenceReady?: boolean;
	loadState?: LocalLoadState;
	lastLoadError?: LoadDiagnostics | null;
	note?: string;
};

export type OptimizationMeasurement = {
	availableMemoryMb?: number | null;
	totalMemoryMb?: number | null;
	serverProcessRssMb?: number | null;
	inferenceProcessRssMb?: number | null;
	runtimeHealth?: string;
	systemCpuPercent?: number | null;
	serverProcessCpuPercent?: number | null;
	storage?: { freeBytes?: number | null };
};

/** `/api/local-ai/memory/optimize` (local_ai.py `optimize_memory`). */
export type OptimizationResult = {
	completed?: boolean;
	before?: OptimizationMeasurement;
	after?: OptimizationMeasurement;
	availableMemoryChangeMb?: number | null;
	modelUnloaded?: boolean;
	noModelWasLoaded?: boolean;
	temporaryBytesRemoved?: number;
	selectedModelPrecheck?: {
		name?: string;
		installed?: boolean;
		availableMemoryMb?: number | null;
		minimumAvailableMb?: number | null;
		passesSafetyPrecheck?: boolean;
		note?: string;
	};
	message?: string;
};

export type RagDocument = {
	path: string;
	name?: string;
	status?: string;
	error?: string | null;
	chunk_count?: number;
	indexed_at?: number;
};
export type RagJob = {
	running?: boolean;
	total?: number;
	done?: number;
	current?: string;
	error?: string;
	results?: Array<Record<string, unknown>>;
};
export type RagStatus = { job?: RagJob; documents?: RagDocument[]; state?: string; error?: string };

export type AgentSource = { path?: string; name?: string; kind?: 'clipboard'; id?: number; folder?: string | null };
/** What mentioned context added to an answer (context_mentions.summary). */
export type MentionSummary = { kind: 'clipboard'; matched: number; used: number; masked: number; limited: boolean };
export type AgentAnswer = {
	answer?: string;
	sources?: AgentSource[];
	indexWarnings?: string[];
	chunks?: number;
	model?: string;
	context?: MentionSummary;
};

/** `/api/agentic/metrics/memory` (health.py `memory_snapshot`). Unsupported values are null. */
export type MemorySnapshot = {
	timestamp?: string;
	system?: { totalBytes?: number | null; usedBytes?: number | null; availableBytes?: number | null; usagePercent?: number | null };
	process?: { rssBytes?: number | null; inferenceRssBytes?: number | null; cpuPercent?: number | null };
	model?: { name?: string | null; id?: string | null; loaded?: boolean };
	context?: { usedTokens?: number | null; maximumTokens?: number | null };
};

export type Conversation = { id: string; title: string; model?: string; created_at?: number; updated_at?: number };
export type ConversationMessage = {
	id?: number;
	role: 'user' | 'assistant' | 'tool' | string;
	content: string;
	model?: string;
	created_at?: number;
	metadata?: { sources?: AgentSource[]; mentions?: MentionRequest[]; context?: MentionSummary } & Record<string, unknown>;
};
export type ConversationDetail = Conversation & { messages?: ConversationMessage[] };

/** One `/api/agentic/activity` event (agent_activity.py `record`). Never contains prompt or answer text. */
export type ActivityEvent = {
	id: number;
	time?: number;
	timestamp?: string;
	requestId?: string;
	conversationId?: string;
	level?: 'DEBUG' | 'INFO' | 'WARN' | 'ERROR' | string;
	source?: string;
	stage?: string;
	status?: string;
	state?: string;
	overview?: boolean;
	message: string;
	metadata?: Record<string, string | number | boolean | null>;
};
export type ActivityPage = { events: ActivityEvent[]; cursor: number; state?: string; retained?: number };

export type AgenticAskRequest = {
	owner: string;
	conversationId: string;
	requestId: string;
	question: string;
	provider: AgentProvider;
	model: string;
	selected: string[];
	mentions?: MentionRequest[];
};

const ownerQuery = (owner: string) => `owner=${encodeURIComponent(owner)}`;

/** Conversation history + Agentic Chat (server.py `/api/conversations*`, `/api/agentic/*`). */
export const agenticApi = {
	conversations: (owner: string) => apiRequest<{ conversations: Conversation[] }>(`/api/conversations?${ownerQuery(owner)}`),
	conversation: (owner: string, id: string) =>
		apiRequest<ConversationDetail>(`/api/conversations/${encodeURIComponent(id)}?${ownerQuery(owner)}`),
	create: (owner: string, model = '', title = 'New chat') =>
		apiRequest<Conversation>('/api/conversations', { method: 'POST', data: { owner, title, model } }),
	rename: (owner: string, id: string, title: string) =>
		apiRequest<{ renamed: boolean }>('/api/conversations/rename', { method: 'POST', data: { owner, id, title } }),
	remove: (owner: string, id: string) =>
		apiRequest<{ deleted: boolean }>('/api/conversations/delete', { method: 'POST', data: { owner, id } }),
	ask: (data: AgenticAskRequest, signal?: AbortSignal) => apiJob<AgentAnswer & { requestId?: string }>('/api/agentic/ask', data, signal),
	activity: (owner: string, after: number) =>
		apiRequest<ActivityPage>(`/api/agentic/activity?${ownerQuery(owner)}&after=${Math.max(0, Math.floor(after))}&limit=512`),
};

export const agentApi = {
	status: () => apiRequest<AgentConfig>('/api/agent/status'),
	files: () => apiRequest<{ items: AgentFile[] }>('/api/agent/files'),
	tags: (data: { path: string; tags: string[] }) => apiRequest('/api/agent/tags', { method: 'PUT', data }),
	localChat: (
		data: {
			question: string;
			selected: string[];
			history: Array<{ role: string; content: string }>;
			model?: string;
			mentions?: MentionRequest[];
		},
		signal?: AbortSignal,
	) => apiJob<AgentAnswer>('/api/local-ai/chat', data, signal),
	ask: (data: { question: string; model: string; selected: string[]; mentions?: MentionRequest[] }, signal?: AbortSignal) =>
		apiJob<AgentAnswer>('/api/agent/ask', data, signal),
	localLogs: () => apiRequest<{ lines: string[] }>('/api/local-ai/logs'),
	localStatus: (model = '') => apiRequest<LocalStatus>(`/api/local-ai/status${model ? `?model=${encodeURIComponent(model)}` : ''}`),
	localAction: <T = Record<string, unknown>>(action: string, data: Record<string, unknown> = {}) =>
		apiRequest<T>(`/api/local-ai/${action}`, { method: 'POST', data }),
	summarize: (data: { path: string; task: string }, signal?: AbortSignal) =>
		apiJob<AgentAnswer>('/api/local-ai/documents/summarize', data, signal),
	ragStatus: () => apiRequest<RagStatus>('/api/rag/status'),
	ragAction: (action: 'index' | 'remove', data: Record<string, unknown>) =>
		apiRequest<Record<string, unknown>>(`/api/rag/${action}`, { method: 'POST', data }),
	memoryMetrics: () => apiRequest<MemorySnapshot>('/api/agentic/metrics/memory'),
};

export type ContextPreviewItem = { id: number; title: string; folder?: string | null; pinned: boolean; secrets: number };
/** Titles of the clipboard entries a question would use (`POST /api/context/preview`). Never returns entry text. */
export const contextApi = {
	preview: (data: { mentions: MentionRequest[]; question: string }) =>
		apiRequest<{ items: ContextPreviewItem[]; matched: number }>('/api/context/preview', { method: 'POST', data }),
};
