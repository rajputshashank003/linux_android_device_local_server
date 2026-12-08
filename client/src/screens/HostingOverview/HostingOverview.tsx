import { Link } from 'react-router-dom';
import { Plus, RefreshCw } from 'lucide-react';
import useHostingOverview from './useHostingOverview';
import HostPage from './common/HostPage';
import { LoadError } from './common/components';
import KpiTiles from './components/KpiTiles';
import RuntimeCard from './components/RuntimeCard';
import ActionCards from './components/ActionCards';
import RecentDeployments from './components/RecentDeployments';

export default function HostingOverview(): React.JSX.Element {
	const view = useHostingOverview();
	const onRefresh = () => void view.refresh();
	return (
		<HostPage
			title='Hosting'
			description='Deploy container images and Node.js apps on this device, then manage them from one place.'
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
			<KpiTiles counts={view.counts} loaded={view.loaded && !view.error} />
			<div className='host-overview-grid'>
				<ActionCards total={view.apps.length} />
				<RuntimeCard status={view.status} error={view.statusError} loaded={view.loaded} />
			</div>
			<RecentDeployments apps={view.recent} total={view.apps.length} loaded={view.loaded} failed={Boolean(view.error)} />
		</HostPage>
	);
}
