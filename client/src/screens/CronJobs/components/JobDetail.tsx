import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Pause, Pencil, Play, RotateCcw, Trash2 } from 'lucide-react';
import { useDialog } from '../../../components/Dialog/DialogContext';
import { cronApi, type CronJob, type CronRun } from '../../../utils/api_request/cron';
import { formatDateTime } from '../../../utils/format';
import usePolling from '../../System/usePolling';
import {
	CATCH_UP_OPTIONS,
	format_ms,
	format_uptime,
	job_state_label,
	job_tone,
	KIND_LABELS,
	run_tone,
	STATUS_LABELS,
	TONE_BADGE,
	TRIGGER_LABELS,
	viewer_time,
	zone_time,
} from '../helpers';
import type { CronJobsState } from '../useCronJobs';
import { KIND_ICONS, RunStrip, StatusDot } from './bits';
import RunDetail from './RunDetail';

type Filter = 'all' | 'failed' | 'success';
const FILTERS: Array<{ value: Filter; label: string }> = [
	{ value: 'all', label: 'All' },
	{ value: 'failed', label: 'Failed' },
	{ value: 'success', label: 'Succeeded' },
];
const PAGE = 25;

type Props = { jobId: number; cron: CronJobsState; onBack: () => void; onEdit: (job: CronJob) => void };

/** One job: stats, schedule, settings and its whole run history (never deleted), newest first. */
export default function JobDetail({ jobId, cron, onBack, onEdit }: Props): React.JSX.Element {
	const dialog = useDialog();
	const [job, setJob] = useState<CronJob | null>(null);
	const [runs, setRuns] = useState<CronRun[]>([]);
	const [hasMore, setHasMore] = useState(false);
	const [filter, setFilter] = useState<Filter>('all');
	const [error, setError] = useState('');
	const [openRun, setOpenRun] = useState<number | null>(null);
	const [loadingMore, setLoadingMore] = useState(false);
	const extended = useRef(false); // older pages were loaded: polling must not reset "has more"

	const load = useCallback(async () => {
		try {
			const [next, page] = await Promise.all([cronApi.job(jobId), cronApi.runs(jobId, { limit: PAGE, status: filter })]);
			setJob(next);
			// Keep older pages the user loaded: replace only the newest page.
			setRuns((current) => {
				const fresh = new Map(page.runs.map((run) => [run.id, run]));
				const oldest = page.runs.length ? page.runs[page.runs.length - 1].id : Infinity;
				return [...page.runs, ...current.filter((run) => run.id < oldest && !fresh.has(run.id))];
			});
			setHasMore((current) => (extended.current ? current : page.hasMore));
			setError('');
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : 'This job could not be loaded.');
		}
	}, [jobId, filter]);

	useEffect(() => {
		setRuns([]);
		setHasMore(false);
		extended.current = false;
		void load();
	}, [load]);
	usePolling(() => void load(), job?.running || job?.queued ? 2_000 : 10_000, true);

	const more = async () => {
		if (!runs.length) return;
		setLoadingMore(true);
		extended.current = true;
		try {
			const page = await cronApi.runs(jobId, { before: runs[runs.length - 1].id, limit: PAGE, status: filter });
			setRuns((current) => [...current, ...page.runs]);
			setHasMore(page.hasMore);
		} finally {
			setLoadingMore(false);
		}
	};

	const after = async (result: unknown) => {
		if (result !== null) await load();
	};
	const remove = async (target: CronJob) => {
		const ok = await dialog.confirm({
			title: `Delete ${target.name}?`,
			message: 'It stops running. Its run history is kept, and you can restore the job later from Deleted jobs.',
			confirmLabel: 'Delete job',
			danger: true,
		});
		if (!ok) return;
		if ((await cron.remove(target)) !== null) onBack();
	};

	if (!job)
		return (
			<section className='cron-detail' aria-busy={!error}>
				<button type='button' className='button sm ghost cron-back' onClick={onBack}>
					<ArrowLeft size={15} aria-hidden='true' />
					All jobs
				</button>
				{error ? (
					<p className='notice error' role='alert'>
						{error}
					</p>
				) : (
					<div className='skeleton cron-detail-skeleton' />
				)}
			</section>
		);

	const tone = job_tone(job);
	const Icon = KIND_ICONS[job.kind];
	const busy = cron.busy[job.id];
	const stats = job.stats;
	const catchUp = CATCH_UP_OPTIONS.find((option) => option.value === job.catchUp)?.label ?? job.catchUp;
	const facts: Array<[string, React.ReactNode]> = [
		['Schedule', job.description],
		[
			'Expression',
			<code key='expression' className='mono'>
				{job.schedule}
			</code>,
		],
		['Timezone', job.timezone],
		[
			'Target',
			<span key='target' className='mono cron-break'>
				{job.target}
			</span>,
		],
		['Missed runs', catchUp],
		['Retries', job.retries ? `${job.retries} after ${job.retryDelay} s` : 'None'],
		['Alerts', job.alert ? `After ${job.alertAfter} failure${job.alertAfter === 1 ? '' : 's'} in a row` : 'Off'],
		['Auto-pause', job.pauseAfter ? `After ${job.pauseAfter} failures in a row` : 'Never'],
		['Last run', job.lastRunAt ? formatDateTime(job.lastRunAt) : 'Never'],
		['Created', job.createdAt ? formatDateTime(job.createdAt) : '—'],
	];
	return (
		<section className='cron-detail' aria-labelledby='cron-detail-title'>
			<button type='button' className='button sm ghost cron-back' onClick={onBack}>
				<ArrowLeft size={15} aria-hidden='true' />
				All jobs
			</button>
			<header className='cron-detail-head'>
				<span className='cron-job-icon lg' aria-hidden='true'>
					<Icon size={20} />
				</span>
				<div className='cron-detail-title'>
					<h3 id='cron-detail-title'>
						<StatusDot tone={tone} />
						{job.name}
					</h3>
					<p className='muted'>
						{KIND_LABELS[job.kind]} · <span className={`badge ${TONE_BADGE[tone]}`}>{job_state_label(job)}</span>
					</p>
				</div>
				<div className='cron-detail-actions'>
					{job.deletedAt ? (
						<button type='button' className='button sm' disabled={busy} onClick={() => void cron.restore(job).then(after)}>
							<RotateCcw size={14} aria-hidden='true' />
							Restore
						</button>
					) : (
						<>
							<button
								type='button'
								className='button sm primary'
								disabled={busy || job.running || job.queued}
								onClick={() => void cron.runNow(job).then(after)}>
								<Play size={14} aria-hidden='true' />
								{job.queued ? 'Queued' : job.running ? 'Running' : 'Run now'}
							</button>
							{job.enabled ? (
								<button type='button' className='button sm' disabled={busy} onClick={() => void cron.pause(job).then(after)}>
									<Pause size={14} aria-hidden='true' />
									Pause
								</button>
							) : (
								<button type='button' className='button sm' disabled={busy} onClick={() => void cron.resume(job).then(after)}>
									Resume
								</button>
							)}
							<button type='button' className='button sm' onClick={() => onEdit(job)}>
								<Pencil size={14} aria-hidden='true' />
								Edit
							</button>
							<button
								type='button'
								className='icon-button sm ghost'
								aria-label={`Delete ${job.name}`}
								data-tooltip='Delete'
								onClick={() => void remove(job)}>
								<Trash2 size={15} aria-hidden='true' />
							</button>
						</>
					)}
				</div>
			</header>

			{job.pausedReason && !job.enabled && <p className='notice warning'>{job.pausedReason}</p>}

			<div className='cron-tiles'>
				<div className='cron-tile'>
					<span className='eyebrow'>Success, 24 h</span>
					<strong>{format_uptime(stats?.uptime24h)}</strong>
				</div>
				<div className='cron-tile'>
					<span className='eyebrow'>Success, 7 days</span>
					<strong>{format_uptime(stats?.uptime7d)}</strong>
				</div>
				<div className='cron-tile'>
					<span className='eyebrow'>Average time</span>
					<strong>{format_ms(stats?.averageMs)}</strong>
				</div>
				<div className='cron-tile'>
					<span className='eyebrow'>Runs kept</span>
					<strong>{stats?.runs ?? 0}</strong>
					<span className='cron-tile-meta'>
						{stats?.successes ?? 0} ok · {stats?.failures ?? 0} failed
					</span>
				</div>
			</div>

			<div className='cron-detail-grid'>
				<section className='cron-card'>
					<h4 className='cron-card-title'>Settings</h4>
					<dl className='cron-facts'>
						{facts.map(([label, value]) => (
							<div key={label}>
								<dt>{label}</dt>
								<dd>{value}</dd>
							</div>
						))}
					</dl>
				</section>
				<section className='cron-card'>
					<h4 className='cron-card-title'>Next runs</h4>
					{job.upcoming?.length ? (
						<ol className='cron-upcoming'>
							{job.upcoming.map((at) => (
								<li key={at}>
									<span>{zone_time(at, job.timezone)}</span>
									{viewer_time(at, job.timezone) && <span className='muted'>{viewer_time(at, job.timezone)} your time</span>}
								</li>
							))}
						</ol>
					) : (
						<p className='muted cron-small'>{job.deletedAt ? 'Deleted jobs do not run.' : 'Paused: nothing is scheduled.'}</p>
					)}
					<h4 className='cron-card-title'>Last 20 runs</h4>
					<RunStrip runs={job.recent} />
				</section>
			</div>

			<section className='cron-card' aria-labelledby='cron-history-title'>
				<div className='cron-card-head'>
					<h4 id='cron-history-title' className='cron-card-title'>
						History <span className='muted'>· never deleted</span>
					</h4>
					<div className='cron-filter' role='group' aria-label='Show runs'>
						{FILTERS.map((option) => (
							<button
								key={option.value}
								type='button'
								className='button sm ghost'
								aria-pressed={filter === option.value}
								onClick={() => setFilter(option.value)}>
								{option.label}
							</button>
						))}
					</div>
				</div>
				{runs.length ? (
					<ul className='cron-runs'>
						{runs.map((run) => (
							<li key={run.id}>
								<button type='button' className='cron-run-row' onClick={() => setOpenRun(run.id)}>
									<StatusDot tone={run_tone(run.status)} />
									<span className='cron-run-status'>{STATUS_LABELS[run.status] ?? run.status}</span>
									<span className='cron-run-when'>{formatDateTime(run.startedAt ?? run.queuedAt ?? '')}</span>
									<span className='cron-run-trigger'>{TRIGGER_LABELS[run.trigger] ?? run.trigger}</span>
									<span className='cron-run-duration'>
										{run.httpStatus ? `${run.httpStatus} · ` : ''}
										{format_ms(run.durationMs)}
									</span>
									<span className='cron-run-text'>{run.summary}</span>
								</button>
							</li>
						))}
					</ul>
				) : (
					<p className='muted cron-small'>{filter === 'all' ? 'No runs yet. Use Run now to try it.' : 'No runs match.'}</p>
				)}
				{hasMore && (
					<button type='button' className='button sm cron-more' onClick={() => void more()} disabled={loadingMore}>
						{loadingMore ? 'Loading…' : 'Show older runs'}
					</button>
				)}
			</section>
			{openRun !== null && (
				<RunDetail
					runId={openRun}
					onClose={() => setOpenRun(null)}
					onCancel={(runId) =>
						void cron
							.cancelRun(runId)
							.then(after)
							.then(() => setOpenRun(null))
					}
				/>
			)}
		</section>
	);
}
