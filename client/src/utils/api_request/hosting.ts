import { apiRequest } from './utils';

export type DeploymentJob = {
	id?: string;
	status?: string;
	progress?: string;
	error?: string;
	lastOutput?: string;
	imageBytes?: number;
	sourceBytes?: number;
	createdAt?: number;
	finishedAt?: number;
};

export type ImageConfiguration = {
	workingDirectory?: string | null;
	hasEntrypoint?: boolean;
	hasDefaultCommand?: boolean;
	exposedPorts?: string[];
	environmentKeys?: string[];
	dockerHealthcheckConfigured?: boolean;
	volumeDeclarations?: number;
};

/** Shape of `hosting.public_app()` in hosting.py. */
export type Deployment = {
	id: string;
	name?: string;
	image_reference?: string;
	host_port?: number | null;
	container_port?: number | null;
	health_path?: string;
	status?: string;
	error?: string | null;
	created_at?: string | number | null;
	updated_at?: string | number | null;
	public?: boolean;
	publicationConfigured?: boolean;
	publicationNotice?: string | null;
	publicUrl?: string | null;
	route?: string;
	environmentKeys?: string[];
	running?: boolean;
	deploymentType?: string;
	runtimeBackend?: string;
	executionMode?: string;
	hostArchitecture?: string;
	imageArchitecture?: string | null;
	architectureCompatible?: boolean | null;
	imageConfiguration?: ImageConfiguration | null;
	unsupportedRequirements?: string[];
	source?: { provider?: string; owner: string; repository: string; branch: string };
	job?: DeploymentJob | null;
};

export type HostingResources = {
	memoryTotalBytes?: number | null;
	memoryAvailableBytes?: number | null;
	storageTotalBytes?: number | null;
	storageFreeBytes?: number | null;
	activeDeployments?: number | null;
	warnings?: string[];
};

/** Shape of `hosting.runtime_status()`. */
export type HostingStatus = {
	available?: boolean;
	runtime?: { name?: string; available?: boolean; version?: string | null; architecture?: string; message?: string };
	backends?: Array<{ id?: string; name?: string; status?: string; details?: string }>;
	limitations?: string[];
	nodeSource?: { available?: boolean; version?: string | null; architecture?: string | null; message?: string };
	storageFreeBytes?: number | null;
	resources?: HostingResources;
	security?: string;
	publicPublishingAvailable?: boolean;
	publicPublishingMessage?: string | null;
};

export type DeploymentLogs = { appId?: string; logs?: string; updatedAt?: string | number | null };

export type DeploymentAction = 'start' | 'stop' | 'restart' | 'redeploy' | 'publish' | 'delete';

export const hostingApi = {
	status: () => apiRequest<HostingStatus>('/api/hosting/status'),
	list: () => apiRequest<{ apps?: Deployment[] }>('/api/hosting/apps'),
	detail: (id: string) => apiRequest<Deployment>(`/api/hosting/apps/${encodeURIComponent(id)}`),
	logs: (id: string) => apiRequest<DeploymentLogs>(`/api/hosting/apps/${encodeURIComponent(id)}/logs`),
	/** OCI image deployment (`hosting._validate_spec`). */
	create: (data: Record<string, unknown>) => apiRequest<Deployment>('/api/hosting/apps', { method: 'POST', data }),
	/** Public GitHub Node.js deployment (`hosting._validate_source_spec`). */
	source: (data: Record<string, unknown>) => apiRequest<Deployment>('/api/hosting/source', { method: 'POST', data }),
	/** Lifecycle action. Delete needs `{ confirm: id }`, publish needs `{ public: boolean }`. */
	action: (id: string, action: DeploymentAction, extra: Record<string, unknown> = {}) =>
		apiRequest<Deployment | { deleted?: boolean }>(`/api/hosting/apps/${encodeURIComponent(id)}`, {
			method: 'POST',
			data: { action, ...extra },
		}),
};
