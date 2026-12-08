import type { StateGroup } from '../common/helpers';

const TILES: Array<{ key: StateGroup; label: string; hint: string }> = [
	{ key: 'running', label: 'Running', hint: 'Healthy and serving' },
	{ key: 'transitioning', label: 'Transitioning', hint: 'Queued, pulling, starting or stopping' },
	{ key: 'stopped', label: 'Stopped', hint: 'Not running' },
	{ key: 'failed', label: 'Failed', hint: 'Needs attention' },
];

export default function KpiTiles({ counts, loaded }: { counts: Record<StateGroup, number>; loaded: boolean }) {
	return (
		<ul className='host-kpis' aria-label='Deployment status summary'>
			{TILES.map((tile) => (
				<li key={tile.key} className={`card host-kpi is-${tile.key}`}>
					<span className='host-kpi-label'>
						<span className='host-dot' aria-hidden='true' />
						{tile.label}
					</span>
					{loaded ? (
						<strong className='host-kpi-value' aria-label={`${tile.label}: ${counts[tile.key]}`}>
							{counts[tile.key]}
						</strong>
					) : (
						<span className='skeleton host-kpi-skeleton' aria-hidden='true' />
					)}
					<small>{tile.hint}</small>
				</li>
			))}
		</ul>
	);
}
