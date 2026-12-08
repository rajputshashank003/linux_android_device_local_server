import type { Deployment } from '../../../utils/api_request/hosting';

/** Server-issued deployment IDs are `uuid4().hex` (hosting.APP_ID_RE). */
export const DEPLOYMENT_ID_RE = /^[a-f0-9]{32}$/;
export const POLL_INTERVAL_MS = 2500;
export const TRANSITIONING = ['queued', 'pulling', 'starting', 'stopping'];

export type StateGroup = 'running' | 'transitioning' | 'stopped' | 'failed';

export const isSafeId = (id: unknown): id is string => typeof id === 'string' && DEPLOYMENT_ID_RE.test(id);

export const isTransitioning = (app: Pick<Deployment, 'status'>): boolean => TRANSITIONING.includes(String(app.status ?? ''));

export const isRunning = (app: Pick<Deployment, 'status' | 'running'>): boolean => Boolean(app.running) && app.status === 'running';

/** One bucket per deployment; transitioning apps are never counted as stopped. */
export function stateGroup(app: Pick<Deployment, 'status' | 'running'>): StateGroup {
	if (isTransitioning(app)) return 'transitioning';
	if (app.status === 'failed') return 'failed';
	if (isRunning(app)) return 'running';
	return 'stopped';
}

export function countByState(apps: Deployment[]): Record<StateGroup, number> {
	const counts: Record<StateGroup, number> = { running: 0, transitioning: 0, stopped: 0, failed: 0 };
	for (const app of apps) counts[stateGroup(app)] += 1;
	return counts;
}

export function statusLabel(app: Pick<Deployment, 'status' | 'running'>): string {
	const status = String(app.status || 'unknown');
	if (status === 'running' && !app.running) return 'Not ready';
	return status.charAt(0).toUpperCase() + status.slice(1);
}

export function statusTone(app: Pick<Deployment, 'status' | 'running'>): string {
	const group = stateGroup(app);
	if (group === 'running') return 'success';
	if (group === 'transitioning') return 'info live';
	if (group === 'failed') return 'danger';
	if (app.status === 'running' && !app.running) return 'warning';
	return 'plain';
}

export const isNodeSource = (app: Deployment): boolean => app.deploymentType === 'node-source';

/** "owner/repo@branch" for Node.js source deployments, otherwise the image reference. */
export function sourceLabel(app: Deployment): string {
	if (isNodeSource(app) && app.source) return `${app.source.owner}/${app.source.repository}@${app.source.branch}`;
	return app.image_reference || 'Unknown image';
}

/** Legacy `inferredName`: repository name, or the last image path segment without tag/digest. */
export function inferName(kind: 'oci' | 'node-source', image: string, repository: string): string {
	const inferred = kind === 'node-source' ? repository.trim() : (image.trim().split('/').pop() ?? '').split('@')[0].split(':')[0];
	return inferred || 'Hosted app';
}

/**
 * Legacy `publicUrl()`: only a published app on an HTTPS page, whose URL is HTTPS, on a separate origin,
 * ends with `/hosted/<id>/` and carries no credentials, is linkable.
 */
export function publicUrl(app: Deployment, location: Pick<Location, 'protocol' | 'origin'> = window.location): string | null {
	if (!app.public || typeof app.publicUrl !== 'string' || !isSafeId(app.id) || location.protocol !== 'https:') return null;
	try {
		const url = new URL(app.publicUrl, location.origin);
		if (url.protocol !== 'https:' || url.origin === location.origin) return null;
		if (!url.pathname.endsWith(`/hosted/${app.id}/`) || url.username || url.password) return null;
		return url.href;
	} catch {
		return null;
	}
}

export function matchesQuery(app: Deployment, query: string): boolean {
	const needle = query.trim().toLowerCase();
	if (!needle) return true;
	return [app.name, app.id, app.image_reference, sourceLabel(app)].some((value) =>
		String(value ?? '')
			.toLowerCase()
			.includes(needle),
	);
}

export function byNewest(a: Deployment, b: Deployment): number {
	return toTime(b.created_at) - toTime(a.created_at);
}

function toTime(value: unknown): number {
	if (typeof value === 'number') return value < 1e12 ? value * 1000 : value;
	const time = new Date(String(value ?? '')).getTime();
	return Number.isNaN(time) ? 0 : time;
}

export const errorMessage = (error: unknown, fallback: string): string =>
	error instanceof Error && error.message ? error.message : fallback;
