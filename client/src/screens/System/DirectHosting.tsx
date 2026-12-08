import { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import DirectActions from './components/DirectActions';
import DirectDiagnostics from './components/DirectDiagnostics';
import DirectStatusCard from './components/DirectStatusCard';
import LogLines from './components/LogLines';
import { linesToRows } from './logHelpers';
import useDirectHosting from './useDirectHosting';
import './System.css';

type LogTab = 'proxy' | 'dns';

/** Optional direct-domain Caddy proxy: status, guarded actions, diagnostics and logs. */
export default function DirectHosting(): React.JSX.Element {
	const direct = useDirectHosting();
	const [logTab, setLogTab] = useState<LogTab>('proxy');
	const report = direct.diagnosis ?? direct.status;
	const logRows = useMemo(() => linesToRows(logTab, direct.logs?.[logTab] ?? []), [direct.logs, logTab]);
	return (
		<section className='sys-panel' aria-labelledby='sys-direct-title'>
			<header className='sys-head'>
				<div>
					<p className='eyebrow'>System</p>
					<h2 id='sys-direct-title'>Direct Hosting</h2>
				</div>
				<div className='sys-head-actions'>
					<button className='button sm' type='button' onClick={() => void direct.refreshStatus()} disabled={direct.busy !== null}>
						<RefreshCw size={14} aria-hidden='true' />
						Refresh
					</button>
				</div>
			</header>

			{direct.statusError && (
				<div className='notice error' role='alert'>
					<span>Status unavailable: {direct.statusError}</span>
					<button className='button sm' type='button' onClick={() => void direct.refreshStatus()}>
						Retry
					</button>
				</div>
			)}
			{direct.message && (
				<div className={`notice ${direct.message.tone}`} role='status'>
					<span>{direct.message.text}</span>
				</div>
			)}

			{direct.loading && !direct.status ? (
				<div className='sys-grid-2' aria-busy='true' aria-label='Loading Direct Hosting'>
					<div className='sys-card skeleton sys-card-skeleton' />
					<div className='sys-card skeleton sys-card-skeleton' />
				</div>
			) : direct.status ? (
				<>
					<DirectActions direct={direct} />
					<div className='sys-grid-2'>
						<DirectStatusCard status={direct.status} />
						{report && <DirectDiagnostics report={report} fresh={Boolean(direct.diagnosis)} />}
					</div>
				</>
			) : null}

			<section className='sys-card' aria-labelledby='sys-direct-logs-title'>
				<header className='sys-card-head'>
					<h3 id='sys-direct-logs-title'>Proxy logs</h3>
					<div className='sys-head-actions'>
						{direct.logs && (
							<div className='pill-tabs sys-level-pills' role='group' aria-label='Log stream'>
								<button type='button' aria-pressed={logTab === 'proxy'} onClick={() => setLogTab('proxy')}>
									Caddy
								</button>
								<button type='button' aria-pressed={logTab === 'dns'} onClick={() => setLogTab('dns')}>
									DNS
								</button>
							</div>
						)}
						<button
							className='button sm'
							type='button'
							onClick={() => void direct.loadLogs()}
							disabled={direct.busy !== null}
							aria-busy={direct.busy === 'logs'}>
							{direct.busy === 'logs' && <span className='spinner' aria-hidden='true' />}
							{direct.logs ? 'Reload logs' : 'Load logs'}
						</button>
					</div>
				</header>
				{direct.logs ? (
					<LogLines rows={logRows} label={`Direct Hosting ${logTab} log`} showSource={false} emptyText='No log output yet.' />
				) : (
					<p className='sys-quiet'>Load the Caddy and DNS updater log tails.</p>
				)}
			</section>
		</section>
	);
}
