import { formatBytes, formatDateTime } from '../../../utils/format';
import { useAgenticContext } from '../context';

/** Device RAM meter (legacy #agenticRamToggle panel). Values the backend cannot measure show as —. */
export default function MemoryPanel(): React.JSX.Element {
	const { memory } = useAgenticContext();
	const snapshot = memory.snapshot;
	const system = snapshot?.system ?? {};
	const percent = system.usagePercent;
	const clamped = percent == null ? 0 : Math.max(0, Math.min(100, percent));
	const tone = clamped >= 90 ? 'danger' : clamped >= 75 ? 'warning' : 'ok';
	const context = snapshot?.context;
	return (
		<section className='agentic-memory' aria-label='Device memory'>
			<div className='agentic-memory-top'>
				<strong>{percent != null ? `${Math.round(percent)}% RAM used` : 'System RAM unavailable'}</strong>
				<span className='agentic-memory-updated'>
					{memory.error && !snapshot
						? memory.error
						: snapshot?.timestamp
							? `Updated ${formatDateTime(snapshot.timestamp)}${memory.stale ? ' · stale' : ''}`
							: ''}
				</span>
			</div>
			<div
				className='agentic-meter'
				data-tone={tone}
				role='meter'
				aria-label='System RAM used'
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={percent ?? undefined}>
				<span style={{ width: `${clamped}%` }} />
			</div>
			<dl className='agentic-memory-grid'>
				<div>
					<dt>Total</dt>
					<dd>{formatBytes(system.totalBytes)}</dd>
				</div>
				<div>
					<dt>Available</dt>
					<dd>{formatBytes(system.availableBytes)}</dd>
				</div>
				<div>
					<dt>Server process</dt>
					<dd>{formatBytes(snapshot?.process?.rssBytes)}</dd>
				</div>
				<div>
					<dt>Inference</dt>
					<dd>{formatBytes(snapshot?.process?.inferenceRssBytes)}</dd>
				</div>
				<div>
					<dt>Model</dt>
					<dd>
						{snapshot?.model?.name ? `${snapshot.model.name} · ${snapshot.model.loaded ? 'loaded' : 'not loaded'}` : 'No active model'}
					</dd>
				</div>
				<div>
					<dt>Context</dt>
					<dd>
						{context?.usedTokens != null
							? `${context.usedTokens.toLocaleString()} / ${context.maximumTokens?.toLocaleString() ?? '?'} tokens`
							: '—'}
					</dd>
				</div>
			</dl>
		</section>
	);
}
