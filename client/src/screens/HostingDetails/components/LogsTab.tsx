import { Download, RefreshCw } from 'lucide-react';
import type { Deployment } from '../../../utils/api_request/hosting';
import { CopyButton, LoadError } from '../../HostingOverview/common/components';
import useDeploymentLogs from '../useDeploymentLogs';
import { logFileName } from '../helpers';

export default function LogsTab({ app }: { app: Deployment }): React.JSX.Element {
	const logs = useDeploymentLogs(app.id, true);
	const text = logs.text ?? '';
	const onRefresh = () => void logs.load();
	const onDownload = () => {
		const href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
		const anchor = document.createElement('a');
		anchor.href = href;
		anchor.download = logFileName(app);
		anchor.click();
		window.setTimeout(() => URL.revokeObjectURL(href), 0);
	};
	return (
		<section className='card' aria-labelledby='host-logs-title'>
			<header className='card-header host-logs-header'>
				<h2 id='host-logs-title'>Application logs</h2>
				<div className='button-row'>
					<label className='host-toggle'>
						<input type='checkbox' checked={logs.autoRefresh} onChange={(event) => logs.setAutoRefresh(event.target.checked)} />
						Auto-refresh
					</label>
					<button type='button' className='button sm' onClick={onRefresh} disabled={logs.loading} aria-busy={logs.loading}>
						<RefreshCw aria-hidden='true' className={logs.loading ? 'host-spin' : undefined} />
						Refresh
					</button>
					<CopyButton text={text} label='Copy logs' what='Logs' className='button sm' showLabel />
					<button type='button' className='button sm' onClick={onDownload} disabled={!text}>
						<Download aria-hidden='true' />
						Download
					</button>
				</div>
			</header>
			<div className='card-body'>
				{logs.error && <LoadError message={logs.error} onRetry={onRefresh} />}
				{logs.text === null && !logs.error && <span className='skeleton host-skeleton-block' aria-label='Loading logs' />}
				{logs.text !== null && (
					<pre className='data-view host-log-view' tabIndex={0} aria-label='Application log output'>
						{text || 'No application logs are available yet.'}
					</pre>
				)}
			</div>
		</section>
	);
}
