import { Pause, Play, RotateCcw } from 'lucide-react';
import type { CronJob } from '../../../utils/api_request/cron';
import { formatDateTime } from '../../../utils/format';
import { job_state_label, job_tone, KIND_LABELS, TONE_BADGE, until, zone_time } from '../helpers';
import { KIND_ICONS, RunStrip, StatusDot } from './bits';

type Props = {
	job: CronJob;
	busy?: boolean;
	onOpen: (job: CronJob) => void;
	onRunNow: (job: CronJob) => void;
	onPause: (job: CronJob) => void;
	onResume: (job: CronJob) => void;
	onRestore?: (job: CronJob) => void;
};

/** One job in the list: state, schedule, target, next run and the last runs. */
export default function JobCard({ job, busy, onOpen, onRunNow, onPause, onResume, onRestore }: Props): React.JSX.Element {
	const tone = job_tone(job);
	const state = job_state_label(job);
	const Icon = KIND_ICONS[job.kind];
	const [next, when] = job.deletedAt
		? [`Deleted ${formatDateTime(job.deletedAt)}`, '']
		: job.enabled && job.nextRunAt
			? [`Next ${until(job.nextRunAt)}`, ` · ${zone_time(job.nextRunAt, job.timezone)}`]
			: [job.pausedReason || 'Paused', ''];
	return (
		<article className='cron-job' data-tone={tone}>
			<button type='button' className='cron-job-main' onClick={() => onOpen(job)} aria-label={`${job.name}: ${state}. Open details`}>
				<span className='cron-job-icon' aria-hidden='true'>
					<Icon size={16} />
				</span>
				<span className='cron-job-text'>
					<span className='cron-job-title'>
						<StatusDot tone={tone} />
						<span className='cron-job-name'>{job.name}</span>
					</span>
					<span className='cron-job-meta'>
						{job.description} · {KIND_LABELS[job.kind]}
					</span>
					<span className='cron-job-target mono'>{job.target}</span>
				</span>
			</button>
			<div className='cron-job-side'>
				<span className={`badge ${TONE_BADGE[tone]}`}>{state}</span>
				<span className={`cron-job-next${!job.enabled && job.pausedReason ? ' warn' : ''}`}>
					{next}
					{when && <span className='cron-job-when'>{when}</span>}
				</span>
				<RunStrip runs={job.recent} />
			</div>
			<div className='cron-job-actions'>
				{job.deletedAt ? (
					onRestore && (
						<button type='button' className='button sm' onClick={() => onRestore(job)} disabled={busy}>
							<RotateCcw size={14} aria-hidden='true' />
							Restore
						</button>
					)
				) : (
					<>
						<button
							type='button'
							className='icon-button sm ghost'
							onClick={() => onRunNow(job)}
							disabled={busy || job.running || job.queued}
							aria-label={`Run ${job.name} now`}
							data-tooltip='Run now'>
							<Play size={15} aria-hidden='true' />
						</button>
						{job.enabled ? (
							<button
								type='button'
								className='icon-button sm ghost'
								onClick={() => onPause(job)}
								disabled={busy}
								aria-label={`Pause ${job.name}`}
								data-tooltip='Pause'>
								<Pause size={15} aria-hidden='true' />
							</button>
						) : (
							<button type='button' className='button sm' onClick={() => onResume(job)} disabled={busy}>
								Resume
							</button>
						)}
					</>
				)}
			</div>
		</article>
	);
}
