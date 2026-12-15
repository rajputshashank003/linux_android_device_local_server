import { useState, type KeyboardEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { DeploymentAction } from '../../utils/api_request/hosting';
import useHostingDetails from './useHostingDetails';
import { usePillTabs } from '../../components/PillTabs/usePillTabs';
import HostPage from '../HostingOverview/common/HostPage';
import { HostNav, LoadError } from '../HostingOverview/common/components';
import DetailsHeader from './components/DetailsHeader';
import OverviewTab from './components/OverviewTab';
import LogsTab from './components/LogsTab';
import DiagnosticsTab from './components/DiagnosticsTab';

const TABS = [
	{ key: 'overview', label: 'Overview' },
	{ key: 'logs', label: 'Logs' },
	{ key: 'diagnostics', label: 'Diagnostics' },
] as const;
type Tab = (typeof TABS)[number]['key'];

export default function HostingDetails(): React.JSX.Element {
	const { id = '' } = useParams();
	const view = useHostingDetails(id);
	const [tab, setTab] = useState<Tab>('overview');
	const tabsRef = usePillTabs(tab);

	if (view.state !== 'ready' || !view.app) {
		const missing = view.state === 'notfound' || view.state === 'invalid';
		return (
			<HostPage title='Deployment details' description='Inspect an application, its access settings, health and logs.'>
				{view.state === 'loading' && (
					<div className='card card-pad host-loading' aria-label='Loading deployment'>
						<span className='skeleton host-skeleton-line' />
						<span className='skeleton host-skeleton-line is-short' />
					</div>
				)}
				{view.state === 'error' && <LoadError message={view.error} onRetry={() => void view.refresh()} />}
				{missing && (
					<div className='card empty-state host-empty'>
						<strong>Deployment not found</strong>
						<span>
							{view.state === 'invalid' ? 'This deployment ID is invalid.' : 'It may have been deleted or is no longer available.'}
						</span>
						<Link className='button primary' to='/host/existing'>
							Back to deployments
						</Link>
					</div>
				)}
			</HostPage>
		);
	}

	const app = view.app;
	const onAction = (action: DeploymentAction) => void view.run(app, action);
	const onTabKey = (event: KeyboardEvent<HTMLDivElement>) => {
		if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
		const index = TABS.findIndex((item) => item.key === tab);
		const next = TABS[(index + (event.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length].key;
		setTab(next);
		document.getElementById(`host-tab-${next}`)?.focus();
	};
	return (
		<section className='host-screen'>
			<DetailsHeader app={app} onAction={onAction} busyAction={view.busyAction} />
			<HostNav />
			{view.error && <LoadError message={view.error} onRetry={() => void view.refresh()} />}
			<div ref={tabsRef} className='pill-tabs host-tabs' role='tablist' aria-label='Deployment sections' onKeyDown={onTabKey}>
				{TABS.map((item) => (
					<button
						key={item.key}
						id={`host-tab-${item.key}`}
						type='button'
						role='tab'
						aria-selected={tab === item.key}
						aria-controls={`host-panel-${item.key}`}
						tabIndex={tab === item.key ? 0 : -1}
						onClick={() => setTab(item.key)}>
						{item.label}
					</button>
				))}
			</div>
			<div role='tabpanel' id={`host-panel-${tab}`} aria-labelledby={`host-tab-${tab}`} className='host-panel'>
				{tab === 'overview' && <OverviewTab app={app} onAction={onAction} busyAction={view.busyAction} />}
				{tab === 'logs' && <LogsTab app={app} />}
				{tab === 'diagnostics' && <DiagnosticsTab app={app} />}
			</div>
		</section>
	);
}
