import { RefreshCw } from 'lucide-react';
import { formatDateTime, formatRelative } from '../../utils/format';
import HealthChecks from './components/HealthChecks';
import HealthTiles from './components/HealthTiles';
import { stateTone, TONE_BADGE } from './helpers';
import useHealth from './useHealth';
import './System.css';

/** Live server health: KPI tiles with rolling sparklines, checks and the raw snapshot. */
export default function Health(): React.JSX.Element {
	const health = useHealth();
	const { snapshot, loading, error } = health;
	const overall = snapshot?.overall ?? (error ? 'unavailable' : 'checking');
	const errors = snapshot?.recentErrors ?? [];
	return (
		<section className='sys-panel' aria-labelledby='sys-health-title'>
			<header className='sys-head'>
				<div>
					<p className='eyebrow'>System</p>
					<h2 id='sys-health-title'>Health</h2>
				</div>
				<div className='sys-head-actions'>
					<span className={`badge ${TONE_BADGE[stateTone(overall)]}`} aria-label={`Overall status ${overall}`}>
						{overall}
					</span>
					<span className='sys-meta' title={health.lastChecked ? formatDateTime(health.lastChecked) : undefined}>
						{health.lastChecked ? `Checked ${formatRelative(health.lastChecked)}` : 'Not checked yet'}
					</span>
					<button className='button sm' type='button' onClick={() => void health.refresh()} disabled={loading}>
						<RefreshCw size={14} aria-hidden='true' />
						Refresh
					</button>
				</div>
			</header>

			{error && (
				<div className='notice error' role='alert'>
					<span>Health snapshot unavailable: {error}</span>
					<button className='button sm' type='button' onClick={() => void health.refresh()}>
						Retry
					</button>
				</div>
			)}

			{loading && !snapshot ? (
				<div className='sys-tiles' aria-busy='true' aria-label='Loading health'>
					{[0, 1, 2, 3].map((index) => (
						<div key={index} className='sys-tile skeleton sys-tile-skeleton' />
					))}
				</div>
			) : snapshot ? (
				<>
					<HealthTiles snapshot={snapshot} history={health.history} />
					<div className='sys-grid-2'>
						<HealthChecks
							snapshot={snapshot}
							live={health.live}
							ready={health.ready}
							probing={health.probing}
							onProbe={() => void health.probeOpenRouter()}
						/>
						<section className='sys-card' aria-labelledby='sys-errors-title'>
							<header className='sys-card-head'>
								<h3 id='sys-errors-title'>Recent errors</h3>
								<span className='sys-meta'>{errors.length}</span>
							</header>
							{errors.length ? (
								<ul className='sys-errors'>
									{errors
										.slice(-8)
										.reverse()
										.map((item, index) => (
											<li key={`${item.time}-${index}`}>
												<span className='sys-dot is-bad' aria-hidden='true' />
												<span className='mono'>{item.event || 'error'}</span>
												<span className='sys-meta'>{String(item.type ?? '')}</span>
												<time className='sys-meta'>{formatRelative(item.time)}</time>
											</li>
										))}
								</ul>
							) : (
								<p className='sys-quiet'>No recent errors in the retained log window.</p>
							)}
						</section>
					</div>
					<details className='sys-raw'>
						<summary>Raw snapshot</summary>
						<pre className='data-view'>{JSON.stringify(snapshot, null, 2)}</pre>
					</details>
				</>
			) : null}
		</section>
	);
}
