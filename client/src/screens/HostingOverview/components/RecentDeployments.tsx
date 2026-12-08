import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import type { Deployment } from '../../../utils/api_request/hosting';
import { formatRelative } from '../../../utils/format';
import { StatusBadge } from '../common/components';
import { sourceLabel } from '../common/helpers';

type Props = { apps: Deployment[]; total: number; loaded: boolean; failed: boolean };

export default function RecentDeployments({ apps, total, loaded, failed }: Props): React.JSX.Element {
	return (
		<section className='card host-recent' aria-labelledby='host-recent-title'>
			<header className='card-header'>
				<h2 id='host-recent-title'>Recent deployments</h2>
				{total > 0 && (
					<Link className='button ghost sm' to='/host/existing'>
						View all {total}
					</Link>
				)}
			</header>
			{!loaded && (
				<div className='card-body host-skeleton-rows' aria-hidden='true'>
					{[0, 1, 2].map((i) => (
						<span key={i} className='skeleton' />
					))}
				</div>
			)}
			{loaded && !failed && apps.length === 0 && (
				<div className='card-body'>
					<div className='empty-state'>
						<strong>No deployments yet</strong>
						<span>Deploy your first container image or Node.js app to see it here.</span>
						<Link className='button primary' to='/host/new'>
							New deployment
						</Link>
					</div>
				</div>
			)}
			{apps.length > 0 && (
				<ul className='host-recent-list'>
					{apps.map((app) => (
						<li key={app.id}>
							<Link to={`/deployed/${encodeURIComponent(app.id)}`} className='host-recent-row'>
								<span className='host-recent-main'>
									<strong>{app.name || 'Unnamed application'}</strong>
									<span className='mono host-truncate'>{sourceLabel(app)}</span>
								</span>
								<StatusBadge app={app} />
								<span className='host-recent-time muted'>{formatRelative(app.created_at)}</span>
								<ChevronRight aria-hidden='true' className='host-chevron' />
							</Link>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
