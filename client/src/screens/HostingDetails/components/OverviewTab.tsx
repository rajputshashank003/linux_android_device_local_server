import { ExternalLink } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Deployment, DeploymentAction } from '../../../utils/api_request/hosting';
import { formatDateTime, formatRelative } from '../../../utils/format';
import { CopyButton } from '../../HostingOverview/common/components';
import { enabledActions } from '../../HostingOverview/common/actions';
import { isNodeSource, publicUrl, sourceLabel } from '../../HostingOverview/common/helpers';
import { healthLabel } from '../helpers';

type Props = {
	app: Deployment;
	onAction: (action: DeploymentAction) => void;

	busyAction?: DeploymentAction;
};

const when = (value: unknown): ReactNode => (value ? <span title={formatDateTime(value)}>{formatRelative(value)}</span> : 'Not available');

export function overviewRows(app: Deployment): Array<[string, ReactNode]> {
	return [
		[
			'Deployment ID',
			<span key='id' className='mono'>
				{app.id}
			</span>,
		],
		[
			isNodeSource(app) ? 'Node.js source' : 'Image',
			<span key='src' className='mono'>
				{sourceLabel(app)}
			</span>,
		],
		['Container port', app.container_port ?? 'Auto-detected'],
		['Host port', app.host_port ?? 'Not assigned'],
		[
			'Health path',
			<span key='hp' className='mono'>
				{app.health_path || '/'}
			</span>,
		],
		['Health', healthLabel(app)],
		['Process', app.running ? 'Running' : 'Stopped'],
		['Created', when(app.created_at)],
		['Updated', when(app.updated_at)],
		['Runtime backend', app.runtimeBackend || 'Not available'],
		['Execution mode', app.executionMode || 'Not available'],
		['Device architecture', app.hostArchitecture || 'Not available'],
		['Image architecture', app.imageArchitecture || 'Not available'],
		['Exposed ports', app.imageConfiguration?.exposedPorts?.join(', ') || 'None declared'],
		[
			'Environment',
			app.environmentKeys?.length ? (
				<span key='env' className='mono'>
					{app.environmentKeys.join(', ')}
				</span>
			) : (
				'None'
			),
		],
	];
}

export default function OverviewTab({ app, onAction, busyAction }: Props): React.JSX.Element {
	const url = publicUrl(app);
	const enabled = enabledActions(app, Boolean(busyAction));
	const route = app.route || `/hosted/${app.id}/`;
	return (
		<div className='host-details-grid'>
			<section className='card' aria-labelledby='host-info-title'>
				<header className='card-header'>
					<h2 id='host-info-title'>Application</h2>
				</header>
				<dl className='host-dl card-body'>
					{overviewRows(app).map(([label, value]) => (
						<div key={label}>
							<dt>{label}</dt>
							<dd>{value}</dd>
						</div>
					))}
				</dl>
			</section>
			<section className='card' aria-labelledby='host-access-title'>
				<header className='card-header'>
					<h2 id='host-access-title'>Access</h2>
					<span className={`badge ${app.public ? 'warning' : 'plain'}`}>{app.public ? 'Public' : 'Private'}</span>
				</header>
				<div className='card-body host-access'>
					{app.public ? (
						<>
							<p>
								{app.running
									? 'Published. The app is reachable without signing in while it runs.'
									: 'Published, but the app is currently stopped.'}
							</p>
							{url ? (
								<div className='host-url-row'>
									<a href={url} target='_blank' rel='noopener noreferrer' className='mono host-truncate'>
										{url}
										<ExternalLink aria-hidden='true' />
									</a>
									<CopyButton text={url} label='Copy public URL' />
								</div>
							) : (
								<p className='host-hint'>Open this page over HTTPS to resolve the published application URL.</p>
							)}
						</>
					) : (
						<>
							<p>Private. This route requires YouNode authentication.</p>
							<div className='host-url-row'>
								<code className='mono host-truncate'>{route}</code>
								<CopyButton text={route} label='Copy private route' what='Route' />
							</div>
						</>
					)}
					{app.publicationNotice && <p className='host-hint'>{app.publicationNotice}</p>}
					<button type='button' className='button sm' disabled={!enabled.publish} onClick={() => onAction('publish')}>
						{app.public ? 'Make private' : 'Publish publicly'}
					</button>
					{!app.public && !app.running && <p className='host-hint'>Start the app before publishing it.</p>}
				</div>
			</section>
		</div>
	);
}
