import { Link } from 'react-router-dom';
import { ArrowLeft, ExternalLink, Play, RotateCw, Square, Trash2, RefreshCcw } from 'lucide-react';
import type { Deployment, DeploymentAction } from '../../../utils/api_request/hosting';
import { CopyButton, StatusBadge } from '../../HostingOverview/common/components';
import { ACTION_LABELS, enabledActions } from '../../HostingOverview/common/actions';
import { publicUrl, sourceLabel } from '../../HostingOverview/common/helpers';

type Props = {
	app: Deployment;
	onAction: (action: DeploymentAction) => void;

	busyAction?: DeploymentAction;
};

export default function DetailsHeader({ app, onAction, busyAction }: Props): React.JSX.Element {
	const enabled = enabledActions(app, Boolean(busyAction));
	const url = publicUrl(app);
	const name = app.name || 'Unnamed application';
	const toggle: DeploymentAction = app.running ? 'stop' : 'start';
	const ToggleIcon = app.running ? Square : Play;
	return (
		<header className='page-header host-header host-details-header'>
			<div>
				<Link className='host-back' to='/host/existing'>
					<ArrowLeft aria-hidden='true' />
					All deployments
				</Link>
				<div className='host-title-row'>
					<h1>{name}</h1>
					<StatusBadge app={app} />
					{app.public && <span className='badge plain'>Public</span>}
				</div>
				<p className='mono host-truncate'>{sourceLabel(app)}</p>
			</div>
			<div className='button-row host-header-actions'>
				{busyAction && (
					<span className='host-busy muted' role='status'>
						<span className='spinner' aria-hidden='true' />
						{ACTION_LABELS[busyAction]}…
					</span>
				)}
				{url && (
					<>
						<a className='button primary' href={url} target='_blank' rel='noopener noreferrer'>
							<ExternalLink aria-hidden='true' />
							Open app
						</a>
						<CopyButton text={url} label='Copy link' className='button' showLabel />
					</>
				)}
				<button type='button' className='button' disabled={!enabled[toggle]} onClick={() => onAction(toggle)}>
					<ToggleIcon aria-hidden='true' />
					{ACTION_LABELS[toggle]}
				</button>
				<button type='button' className='button' disabled={!enabled.restart} onClick={() => onAction('restart')}>
					<RotateCw aria-hidden='true' />
					Restart
				</button>
				<button type='button' className='button' disabled={!enabled.redeploy} onClick={() => onAction('redeploy')}>
					<RefreshCcw aria-hidden='true' />
					Redeploy
				</button>
				<button type='button' className='button danger' disabled={!enabled.delete} onClick={() => onAction('delete')}>
					<Trash2 aria-hidden='true' />
					Delete
				</button>
			</div>
		</header>
	);
}
