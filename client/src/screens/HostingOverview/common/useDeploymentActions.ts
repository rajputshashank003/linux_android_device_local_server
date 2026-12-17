import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useDialog } from '../../../components/Dialog/DialogContext';
import { hostingApi, type Deployment, type DeploymentAction } from '../../../utils/api_request/hosting';
import { ACTION_PROGRESS } from './actions';
import { errorMessage } from './helpers';

type Options = {
	/** Called after a successful non-delete action (e.g. refresh). */
	onSettled?: () => Promise<void> | void;
	/** Called after a successful delete. */
	onDeleted?: (app: Deployment) => void;
};

const appName = (app: Deployment) => app.name || 'this deployment';

/** Confirmation, busy state and error feedback for lifecycle actions. Never rejects. */
export default function useDeploymentActions({ onSettled, onDeleted }: Options = {}) {
	const { confirm } = useDialog();
	const [busy, setBusy] = useState<Record<string, DeploymentAction>>({});
	const busyRef = useRef(new Set<string>());
	const mounted = useRef(true);
	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);

	const askFirst = useCallback(
		async (app: Deployment, action: DeploymentAction): Promise<boolean> => {
			if (action === 'delete')
				return confirm({
					title: `Delete ${appName(app)}?`,
					message: 'The deployment, its logs and its downloaded image or source are removed. This cannot be undone.',
					confirmLabel: 'Delete deployment',
					danger: true,
				});
			if (action === 'redeploy')
				return confirm({
					title: `Redeploy ${appName(app)}?`,
					message: 'The image or source is fetched again and the application is recreated.',
					confirmLabel: 'Redeploy',
				});
			if (action === 'publish' && !app.public)
				return confirm({
					title: 'Make this application public?',
					message:
						'Public applications bypass YouNode authentication and are reachable by anyone with the link. Only publish applications you trust.',
					confirmLabel: 'Publish',
					danger: true,
				});
			return true;
		},
		[confirm],
	);

	const run = useCallback(
		async (app: Deployment, action: DeploymentAction): Promise<boolean> => {
			if (busyRef.current.has(app.id)) return false;
			if (!(await askFirst(app, action))) return false;
			busyRef.current.add(app.id);
			setBusy((current) => ({ ...current, [app.id]: action }));
			const toastId = toast.loading(`${ACTION_PROGRESS[action]} ${appName(app)}…`);
			try {
				const extra = action === 'delete' ? { confirm: app.id } : action === 'publish' ? { public: !app.public } : undefined;
				await hostingApi.action(app.id, action, extra);
				toast.success(
					action === 'delete'
						? `${app.name || 'Deployment'} deleted.`
						: action === 'publish'
							? app.public
								? 'Application is now private.'
								: 'Application published.'
							: `${action.charAt(0).toUpperCase() + action.slice(1)} requested for ${appName(app)}.`,
					{ id: toastId },
				);
				if (action === 'delete') onDeleted?.(app);
				else await onSettled?.();
				return true;
			} catch (error) {
				toast.error(errorMessage(error, `Could not ${action} ${appName(app)}.`), { id: toastId });
				try {
					await onSettled?.();
				} catch {
					/* the refresh reports its own error state */
				}
				return false;
			} finally {
				busyRef.current.delete(app.id);
				if (mounted.current)
					setBusy((current) => {
						const next = { ...current };
						delete next[app.id];
						return next;
					});
			}
		},
		[askFirst, onDeleted, onSettled],
	);

	return { busy, run };
}
