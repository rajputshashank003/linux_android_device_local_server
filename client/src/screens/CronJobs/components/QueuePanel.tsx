import { useState } from 'react';
import { ChevronDown, ListOrdered, X } from 'lucide-react';
import type { CronOverview } from '../../../utils/api_request/cron';
import { formatDateTime } from '../../../utils/format';
import { TRIGGER_LABELS, until } from '../helpers';
import { StatusDot } from './bits';

type Props = {
	overview: CronOverview;
	busy: Record<number, boolean>;
	onCancel: (runId: number) => void;
	onOpenJob: (jobId: number) => void;
};

/** What runs now and what waits, in the order the workers take it. Shown only while something is going. */
export default function QueuePanel({ overview, busy, onCancel, onOpenJob }: Props): React.JSX.Element | null {
	const [open, setOpen] = useState(false);
	const { queue, limits } = overview;
	if (!queue.running.length && !queue.queuedCount) return null;
	const waiting = queue.queuedCount;
	const summary = [
		queue.running.length ? `${queue.running.length} running` : '',
		waiting ? `${waiting} waiting` : '',
		`${limits.workers} at a time, ${limits.scripts} script`,
	]
		.filter(Boolean)
		.join(' · ');
	return (
		<section className='cron-queue' aria-label='Run queue'>
			<button type='button' className='cron-queue-head' aria-expanded={open} onClick={() => setOpen((value) => !value)}>
				<ListOrdered size={16} aria-hidden='true' />
				<span className='cron-queue-title'>Queue</span>
				<span className='cron-queue-summary'>{summary}</span>
				<ChevronDown size={16} aria-hidden='true' className='cron-chevron' />
			</button>
			{(queue.waitingForMemory || queue.catchUpAfter) && (
				<p className='cron-queue-note'>
					{queue.waitingForMemory && 'A script is waiting for free memory. '}
					{queue.catchUpAfter &&
						`Catch-up runs start ${until(queue.catchUpAfter) === 'now' ? 'in a moment' : until(queue.catchUpAfter)}, once YouNode has settled.`}
				</p>
			)}
			{open && (
				<ol className='cron-queue-list'>
					{queue.running.map((item) => (
						<li key={item.runId} className='cron-queue-item'>
							<StatusDot tone='busy' />
							<button type='button' className='cron-link' onClick={() => onOpenJob(item.jobId)}>
								{item.name}
							</button>
							<span className='cron-queue-meta'>
								Running{item.startedAt ? ` since ${formatDateTime(item.startedAt)}` : ''} · {TRIGGER_LABELS[item.trigger]}
							</span>
						</li>
					))}
					{queue.queued.map((item) => (
						<li key={item.runId} className='cron-queue-item'>
							<span className='cron-queue-position' aria-label={`Position ${item.position}`}>
								{item.position}
							</span>
							<button type='button' className='cron-link' onClick={() => onOpenJob(item.jobId)}>
								{item.name}
							</button>
							<span className='cron-queue-meta'>
								{TRIGGER_LABELS[item.trigger]}
								{item.scheduledFor && item.trigger === 'catch-up' ? ` for ${formatDateTime(item.scheduledFor)}` : ''}
							</span>
							<button
								type='button'
								className='icon-button sm ghost'
								aria-label={`Remove ${item.name} from the queue`}
								data-tooltip='Remove from queue'
								disabled={busy[-item.runId]}
								onClick={() => onCancel(item.runId)}>
								<X size={14} aria-hidden='true' />
							</button>
						</li>
					))}
					{waiting > queue.queued.length && <li className='cron-queue-more'>and {waiting - queue.queued.length} more</li>}
				</ol>
			)}
		</section>
	);
}
