import type { Deployment, DeploymentAction } from '../../../utils/api_request/hosting';
import { isTransitioning } from './helpers';

export type ActionState = Record<DeploymentAction, boolean>;

export const ACTION_LABELS: Record<DeploymentAction, string> = {
	start: 'Start',
	stop: 'Stop',
	restart: 'Restart',
	redeploy: 'Redeploy',
	publish: 'Publish',
	delete: 'Delete',
};

export const ACTION_PROGRESS: Record<DeploymentAction, string> = {
	start: 'Starting',
	stop: 'Stopping',
	restart: 'Restarting',
	redeploy: 'Redeploying',
	publish: 'Updating visibility of',
	delete: 'Deleting',
};

/** Legacy `details()` button rules: which lifecycle actions make sense in the current state. */
export function enabledActions(app: Deployment, busy: boolean): ActionState {
	const pending = busy || isTransitioning(app);
	const running = Boolean(app.running);
	return {
		start: !pending && !running,
		stop: !pending && running,
		restart: !pending && running,
		redeploy: !pending,
		publish: !pending && (Boolean(app.public) || (running && app.publicationConfigured !== false)),
		delete: !pending,
	};
}
