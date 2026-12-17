import toast from 'react-hot-toast';
import { formatRelative } from '../../utils/format';
import LogLines from './components/LogLines';
import LogToolbar from './components/LogToolbar';
import { rowsToLogFile } from './logHelpers';
import useLogs from './useLogs';
import './System.css';

function downloadText(filename: string, text: string): void {
	const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
	const anchor = document.createElement('a');
	anchor.href = url;
	anchor.download = filename;
	document.body.append(anchor);
	anchor.click();
	anchor.remove();
	window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Server activity events and service log tails with filters, search, follow mode and export. */
export default function Logs(): React.JSX.Element {
	const logs = useLogs();
	const limits = logs.data?.limits;
	const paused = logs.autoRefresh && !logs.following;
	const onDownload = () => {
		try {
			downloadText(`younode-${new Date().toISOString().replace(/[:.]/g, '-')}.log`, rowsToLogFile(logs.rows));
		} catch {
			toast.error('Could not create the log file.');
		}
	};
	return (
		<section className='sys-panel' aria-labelledby='sys-logs-title'>
			<header className='sys-head'>
				<div>
					<p className='eyebrow'>System</p>
					<h2 id='sys-logs-title'>Logs</h2>
				</div>
				<div className='sys-head-actions'>
					{logs.autoRefresh && <span className={`badge ${paused ? 'warning' : 'success live'}`}>{paused ? 'Paused' : 'Live'}</span>}
					<span className='sys-meta'>
						{logs.refreshedAt ? `Refreshed ${formatRelative(logs.refreshedAt)}` : 'Loading…'}
						{limits?.rotationMiB ? ` · rotating ${limits.rotationMiB} MiB × ${limits.rotatedFiles ?? 0}` : ''}
					</span>
				</div>
			</header>

			<LogToolbar logs={logs} onDownload={onDownload} />

			{logs.error && (
				<div className='notice error' role='alert'>
					<span>Could not load logs: {logs.error}</span>
					<button className='button sm' type='button' onClick={() => void logs.refresh()}>
						Retry
					</button>
				</div>
			)}
			{logs.cleared && (
				<div className='notice'>
					<span>View cleared. Only new lines appear.</span>
					<button className='button sm ghost' type='button' onClick={logs.showAll}>
						Show all
					</button>
				</div>
			)}
			{paused && (
				<div className='notice warning'>
					<span>Auto-refresh paused while you read older lines.</span>
					<button className='button sm' type='button' onClick={() => logs.setFollowing(true)}>
						Jump to latest
					</button>
				</div>
			)}

			{logs.loading && !logs.data ? (
				<div className='sys-log skeleton' aria-busy='true' aria-label='Loading logs' />
			) : (
				<LogLines
					rows={logs.rows}
					label='Server logs'
					emptyText={logs.data ? 'No matching lines in the retained log window.' : 'Logs are unavailable.'}
					follow={logs.following}
					onFollowChange={logs.setFollowing}
				/>
			)}
			{logs.data?.privacy && <p className='sys-quiet'>{logs.data.privacy}</p>}
		</section>
	);
}
