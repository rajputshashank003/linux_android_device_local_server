import type {
	AgentConfig,
	AgentFile,
	AgentProvider,
	LoadDiagnostics,
	LocalModelSpec,
	LocalStatus,
	OptimizationResult,
} from '../../utils/api_request/agent';

export const MAX_SELECTED_FILES = 6;
export const MAX_SELECTED_IMAGES = 3;
export const VISION_MODEL = 'nvidia/nemotron-3.5-super-vl:free';
export const PDF_TASKS = [
	{ value: 'summary', label: 'Summary' },
	{ value: 'detailed', label: 'Detailed summary' },
	{ value: 'key-points', label: 'Key points' },
	{ value: 'explain', label: 'Explain simply' },
] as const;

export type AgentModel = {
	id: string;
	label: string;
	provider: AgentProvider;
	meta?: string;
	installed?: boolean;
	minimumRuntimeBuild?: number | null;
	runtimeBuild?: number | null;
	runtimeCompatible?: boolean | null;
	runtimeMessage?: string;
};

export type ModelReadiness = {
	state: 'remote' | 'not-installed' | 'downloading' | 'loading' | 'installed' | 'ready' | 'unsupported-runtime';
	label: string;
	percent?: number;
};

/** Combine OpenRouter and local model lists. Pure: the order the two requests resolve in cannot drop either list. */
export function buildModels(config: AgentConfig | null, local: LocalStatus | null): AgentModel[] {
	const remote = (config?.models ?? []).map<AgentModel>((entry) => ({
		id: String(entry.id),
		label: String(entry.label || entry.id),
		provider: 'openrouter',
	}));
	const locals = (local?.models ?? []).map<AgentModel>((entry: LocalModelSpec) => ({
		id: String(entry.id),
		label: String(entry.name || entry.id),
		provider: 'local',
		meta: [entry.parameters, entry.quantization, entry.sizeLabel, entry.architecture].filter(Boolean).join(' · '),
		installed: Boolean(entry.installed),
		minimumRuntimeBuild: entry.minimumRuntimeBuild,
		runtimeBuild: entry.runtimeBuild,
		runtimeCompatible: entry.runtimeCompatible,
		runtimeMessage: entry.runtimeMessage,
	}));
	return [...remote, ...locals];
}

/** Saved selections are `provider:model`; the legacy UI also stored bare model ids. */
export function parseSelection(saved: string): { provider: AgentProvider | null; model: string } {
	if (saved.startsWith('local:')) return { provider: 'local', model: saved.slice(6) };
	if (saved.startsWith('openrouter:')) return { provider: 'openrouter', model: saved.slice(11) };
	return { provider: null, model: saved };
}

/** Choose a model that is valid for the provider: preferred → active local model → first available. */
export function pickModel(provider: AgentProvider, models: AgentModel[], local: LocalStatus | null, preferred = ''): string {
	const options = models.filter((entry) => entry.provider === provider);
	if (preferred && options.some((entry) => entry.id === preferred)) return preferred;
	if (provider === 'local' && local?.activeModel && options.some((entry) => entry.id === local.activeModel)) return local.activeModel;
	return options[0]?.id ?? '';
}

export function downloadPercent(local: LocalStatus | null, model?: string): number | null {
	const download = local?.download;
	if (!download?.running || (model && download.model && download.model !== model)) return null;
	const total = Number(download.total) || 0;
	return total > 0 ? Math.min(100, Math.floor((100 * (Number(download.received) || 0)) / total)) : 0;
}

/** Legacy modelLoadStageText: maps the backend load stage to a sentence. */
export function modelLoadStageText(stage: string | null | undefined, name = 'Selected model', available?: number | null): string {
	const suffix = available == null ? '' : ` · ${available} MiB available`;
	const messages: Record<string, string> = {
		verifying: `Validating ${name} model files and runtime`,
		unloading_previous: `Unloading the previous model before switching${suffix}`,
		checking_memory: `Checking available RAM for ${name}${suffix}`,
		starting_runtime: `Starting the local inference runtime for ${name}`,
		waiting_health: 'Runtime started; waiting for its health check',
		ready: `${name} loaded and responding`,
		failed: `Loading ${name} failed`,
	};
	return (stage && messages[stage]) || `Preparing ${name}${suffix}`;
}

/** Readiness of one model, always derived from real backend state. */
export function modelReadiness(model: AgentModel | undefined, local: LocalStatus | null): ModelReadiness {
	if (!model) return { state: 'not-installed', label: 'No model selected' };
	if (model.provider === 'openrouter') return { state: 'remote', label: 'Cloud model' };
	const percent = downloadPercent(local, model.id);
	if (percent !== null) return { state: 'downloading', label: `Downloading ${percent}%`, percent };
	if (local?.loadState?.loading && local.loadState.model === model.id) return { state: 'loading', label: 'Loading…' };
	if (local?.inferenceReady && local.activeModel === model.id) return { state: 'ready', label: 'Ready' };
	if (model.minimumRuntimeBuild != null && model.runtimeCompatible !== true)
		return {
			state: 'unsupported-runtime',
			label: model.runtimeCompatible === false ? 'Runtime update required' : 'Runtime verification required',
		};
	if (model.installed) return { state: 'installed', label: 'Installed · not loaded' };
	return { state: 'not-installed', label: 'Not installed' };
}

export function isPdf(file: Pick<AgentFile, 'name' | 'path'>): boolean {
	return /\.pdf$/i.test(file.name) || /\.pdf$/i.test(file.path);
}

export function fileKind(file: AgentFile): 'folder' | 'image' | 'pdf' | 'document' | 'other' {
	if (file.folder) return 'folder';
	if (file.vision) return 'image';
	if (isPdf(file)) return 'pdf';
	return file.indexable ? 'document' : 'other';
}

/** Diagnostics from a failed activation response, else the backend's last recorded load error. */
export function loadDiagnostics(error: unknown, local: LocalStatus | null): LoadDiagnostics | null {
	const payload = (error as { payload?: { diagnostics?: LoadDiagnostics } } | null)?.payload;
	return payload?.diagnostics ?? local?.lastLoadError ?? null;
}

export function describeDiagnostics(message: string, d: LoadDiagnostics | null): string {
	if (!d) return message;
	const parts = [message];
	if (d.availableMemoryMb != null) parts.push(`Available RAM: ${d.availableMemoryMb} MiB.`);
	if (d.estimatedMemoryMb) parts.push(`Estimated requirement: ${d.estimatedMemoryMb.low}–${d.estimatedMemoryMb.high} MiB.`);
	const minimum = d.minimumAvailableMb ?? d.minimumMemoryMbToLoad;
	if (minimum != null) parts.push(`Safety threshold: ${minimum} MiB.`);
	return parts.join(' ');
}

const mib = (value: number | null | undefined): string => (value == null ? 'unavailable' : `${value} MiB`);

/** Legacy renderOptimization headline + measured before/after values. */
export function optimizationSummary(result: OptimizationResult): { headline: string; rows: Array<[string, string, string]> } {
	const before = result.before ?? {},
		after = result.after ?? {};
	const delta =
		result.availableMemoryChangeMb == null
			? 'change unavailable'
			: `${result.availableMemoryChangeMb >= 0 ? '+' : ''}${result.availableMemoryChangeMb} MiB`;
	const state = result.noModelWasLoaded
		? 'No model was loaded before optimization.'
		: result.modelUnloaded
			? 'The active model was unloaded; model files were preserved.'
			: 'The active model was not unloaded.';
	return {
		headline: `${state} Available RAM changed by ${delta}.`,
		rows: [
			['Available RAM', mib(before.availableMemoryMb), mib(after.availableMemoryMb)],
			['Server process', mib(before.serverProcessRssMb), mib(after.serverProcessRssMb)],
			['Inference process', mib(before.inferenceProcessRssMb), mib(after.inferenceProcessRssMb)],
		],
	};
}

export const errorText = (error: unknown, fallback: string): string => (error instanceof Error && error.message ? error.message : fallback);

/** Local model is chosen, loaded and answering. */
export const isLocalReady = (local: LocalStatus | null, model: string): boolean =>
	Boolean(model && local?.inferenceReady && local.activeModel === model);
