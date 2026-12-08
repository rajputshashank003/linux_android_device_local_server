import { Link } from 'react-router-dom';
import { Plus, RefreshCw } from 'lucide-react';
import useHostingExisting from './useHostingExisting';
import HostPage from '../HostingOverview/common/HostPage';
import { LoadError } from '../HostingOverview/common/components';
import FilterBar from './components/FilterBar';
import DeploymentCard from './components/DeploymentCard';
import type { Deployment, DeploymentAction } from '../../utils/api_request/hosting';

export default function HostingExisting(): React.JSX.Element {
	const view = useHostingExisting();
	const onRefresh = () => void view.refresh();
	const onAction = (app: Deployment, action: DeploymentAction) => void view.run(app, action);
	const onClear = () => {
		view.setQuery('');
		view.setFilter('all');
	};
	const hasApps = view.apps.length > 0;
	return (
		<HostPage
			title='Deployments'
			description='Applications managed by this device. Start, stop and inspect them here.'
			actions={
				<>
					<button type='button' className='button' onClick={onRefresh} disabled={view.refreshing} aria-busy={view.refreshing}>
						<RefreshCw aria-hidden='true' className={view.refreshing ? 'host-spin' : undefined} />
						Refresh
					</button>
					<Link className='button primary' to='/host/new'>
						<Plus aria-hidden='true' />
						New deployment
					</Link>
				</>
			}>
			{view.error && <LoadError message={view.error} onRetry={onRefresh} />}
			{hasApps && (
				<FilterBar
					query={view.query}
					filter={view.filter}
					total={view.apps.length}
					counts={view.counts}
					onQuery={view.setQuery}
					onFilter={view.setFilter}
				/>
			)}
			{!view.loaded && (
				<ul className='host-app-list' aria-label='Loading deployments'>
					{[0, 1, 2].map((i) => (
						<li key={i} className='card host-app-card'>
							<span className='skeleton host-skeleton-line' />
							<span className='skeleton host-skeleton-line is-short' />
						</li>
					))}
				</ul>
			)}
			{view.loaded && !view.error && !hasApps && (
				<div className='card empty-state host-empty'>
					<strong>No deployments yet</strong>
					<span>Deploy a container image or a GitHub Node.js repo to see it here.</span>
					<Link className='button primary' to='/host/new'>
						New deployment
					</Link>
				</div>
			)}
			{hasApps && view.visible.length === 0 && (
				<div className='card empty-state host-empty'>
					<strong>No matching deployments</strong>
					<span>Try a different search or status filter.</span>
					<button type='button' className='button' onClick={onClear}>
						Clear filters
					</button>
				</div>
			)}
			{view.visible.length > 0 && (
				<ul className='host-app-list' aria-label='Deployments'>
					{view.visible.map((app) => (
						<DeploymentCard key={app.id} app={app} busyAction={view.busy[app.id]} onAction={onAction} />
					))}
				</ul>
			)}
		</HostPage>
	);
}
