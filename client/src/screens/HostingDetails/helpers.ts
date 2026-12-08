import type { Deployment } from '../../utils/api_request/hosting';
import { isNodeSource } from '../HostingOverview/common/helpers';

export type StepState = 'done' | 'current' | 'pending' | 'failed';
export type Step = { label: string; state: StepState };

/** Index of the furthest lifecycle step the deployment has reached (see hosting._run_job). */
function reachedStep(app: Deployment): number {
	const progress = String(app.job?.progress ?? '');
	if (app.status === 'running' && app.running) return 4;
	if (app.status === 'starting' || progress === 'starting') return 3;
	if (progress === 'image-ready' || progress === 'source-ready') return 2;
	if (app.status === 'pulling') return 1;
	if (app.status === 'queued') return 0;
	return -1;
}

/** Job progress as ordered steps. Returns [] for settled apps without an active or failed job. */
export function jobSteps(app: Deployment): Step[] {
	const node = isNodeSource(app);
	const labels = [
		'Queued',
		node ? 'Cloning source' : 'Pulling image',
		node ? 'Dependencies installed' : 'Image ready',
		'Starting',
		'Running',
	];
	const failed = app.status === 'failed' || app.job?.status === 'failed';
	const reached = reachedStep(app);
	if (reached < 0 && !failed) return [];
	if (!app.job && !failed && reached === 4) return [];
	const at = failed ? Math.max(reached, 0) : reached;
	return labels.map((label, index) => ({
		label,
		state: index < at ? 'done' : index === at ? (failed ? 'failed' : reached === 4 ? 'done' : 'current') : 'pending',
	}));
}

export function healthLabel(app: Deployment): string {
	return app.running && app.status === 'running' ? 'Ready' : 'Not currently ready';
}

/** Filename-safe download name for logs. */
export function logFileName(app: Pick<Deployment, 'id' | 'name'>): string {
	const base = String(app.name || app.id)
		.replace(/[^A-Za-z0-9._-]+/g, '-')
		.replace(/^-+|-+$/g, '');
	return `${base || 'deployment'}.log`;
}
