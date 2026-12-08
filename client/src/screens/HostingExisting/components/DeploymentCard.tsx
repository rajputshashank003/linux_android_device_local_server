import { Link } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import type { Deployment, DeploymentAction } from '../../../utils/api_request/hosting';
import { formatRelative, formatDateTime } from '../../../utils/format';
import { CopyButton, StatusBadge } from '../../HostingOverview/common/components';
import ActionMenu from '../../HostingOverview/common/ActionMenu';
import { ACTION_LABELS, enabledActions } from '../../HostingOverview/common/actions';
import { isNodeSource, publicUrl, sourceLabel } from '../../HostingOverview/common/helpers';

type Props = {
	app: Deployment;
	onAction: (app: Deployment, action: DeploymentAction) => void;

	busyAction?: DeploymentAction;
};

/** One deployment in the list: identity, facts, public URL and state-aware actions (legacy `deploymentCard`). */
export default function DeploymentCard({ app, onAction, busyAction }: Props): React.JSX.Element {
	const name = app.name || 'Unnamed application';
	const enabled = enabledActions(app, Boolean(busyAction));
	const url = publicUrl(app);
	const port = app.container_port ?? app.host_port;
	const primary: DeploymentAction | null = app.running ? 'stop' : enabled.start ? 'start' : null;
	const run = (action: DeploymentAction) => () => onAction(app, action);
	return (
		<li className='card host-app-card' aria-busy={Boolean(busyAction)}>
			<div className='host-app-head'>
				<div className='host-app-title'>
					<Link to={`/deployed/${encodeURIComponent(app.id)}`} className='host-app-name'>
						{name}
					</Link>
					<StatusBadge app={app} />
					{app.public && <span className='badge plain'>Public</span>}
				</div>
				<div className='host-app-actions'>
					{busyAction && (
						<span className='host-busy muted' role='status'>
							<span className='spinner' aria-hidden='true' />
							{ACTION_LABELS[busyAction]}…
						</span>
					)}
					{primary && (
						<button type='button' className='button sm' disabled={!enabled[primary]} onClick={run(primary)}>
							{ACTION_LABELS[primary]}
						</button>
					)}
					<Link className='button sm ghost' to={`/deployed/${encodeURIComponent(app.id)}`}>
						Details
					</Link>
					<ActionMenu
						label={`More actions for ${name}`}
						items={[
							{ key: 'restart', label: 'Restart', onSelect: run('restart'), disabled: !enabled.restart },
							{ key: 'redeploy', label: 'Redeploy', onSelect: run('redeploy'), disabled: !enabled.redeploy },
							{
								key: 'publish',
								label: app.public ? 'Make private' : 'Publish',
								onSelect: run('publish'),
								disabled: !enabled.publish,
							},
							{ key: 'delete', label: 'Delete', onSelect: run('delete'), disabled: !enabled.delete, danger: true },
						]}
					/>
				</div>
			</div>
			<p className='host-app-source mono host-truncate' title={sourceLabel(app)}>
				<span className='host-app-kind'>{isNodeSource(app) ? 'Node.js' : 'Image'}</span>
				{sourceLabel(app)}
			</p>
			<dl className='host-app-facts'>
				<div>
					<dt>Port</dt>
					<dd className='mono-num'>{port ?? 'Auto'}</dd>
				</div>
				<div>
					<dt>Created</dt>
					<dd title={formatDateTime(app.created_at)}>{formatRelative(app.created_at)}</dd>
				</div>
				<div>
					<dt>Runtime</dt>
					<dd>{app.runtimeBackend || '—'}</dd>
				</div>
			</dl>
			{url && (
				<div className='host-url-row'>
					<a href={url} target='_blank' rel='noopener noreferrer' className='mono host-truncate'>
						{url}
						<ExternalLink aria-hidden='true' />
					</a>
					<CopyButton text={url} label={`Copy public URL for ${name}`} />
				</div>
			)}
			{app.error && <p className='host-app-error'>{app.error}</p>}
		</li>
	);
}
