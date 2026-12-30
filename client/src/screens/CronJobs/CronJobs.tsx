import { useEffect, useMemo, useState } from 'react';
import { Bell, Braces, Globe, HeartPulse, Plus, RefreshCw, X } from 'lucide-react';
import { cronApi, type CronDraft, type CronJob, type CronKind } from '../../utils/api_request/cron';
import { formatBytes, formatDateTime, formatRelative } from '../../utils/format';
import AlertSettings from './components/AlertSettings';
import JobCard from './components/JobCard';
import JobDetail from './components/JobDetail';
import JobEditor from './components/JobEditor';
import QueuePanel from './components/QueuePanel';
import { browser_timezone, draft_from_job, filter_jobs, new_draft, type JobFilter } from './helpers';
import useCronJobs from './useCronJobs';
import './CronJobs.css';

const TEMPLATES: Array<{ kind: CronKind; title: string; text: string; icon: typeof Globe }> = [
	{ kind: 'health', title: 'Watch a website', text: 'Check every 5 minutes and get an alert when it goes down.', icon: HeartPulse },
	{ kind: 'http', title: 'Call a URL', text: 'Hit a webhook or an API on a schedule, and keep every response.', icon: Globe },
	{ kind: 'script', title: 'Run JavaScript', text: 'Fetch data, log it, return a value for the next run.', icon: Braces },
];

/** Cron Jobs: scheduled HTTP requests, health checks and sandboxed JavaScript, with a run queue and full history. */
export default function CronJobs(): React.JSX.Element {
	const cron = useCronJobs();
	const { overview, error, loading } = cron;
	const [openJob, setOpenJob] = useState<number | null>(null);
	const [editor, setEditor] = useState<CronDraft | null>(null);
	const [alertsOpen, setAlertsOpen] = useState(false);
	const [filter, setFilter] = useState<JobFilter>('all');
	const [showDeleted, setShowDeleted] = useState(false);
	const [deleted, setDeleted] = useState<CronJob[] | null>(null);
	const [dismissed, setDismissed] = useState('');

	const jobs = useMemo(() => overview?.jobs ?? [], [overview]);
	const counts = useMemo(
		() => ({ all: jobs.length, failing: filter_jobs(jobs, 'failing').length, paused: filter_jobs(jobs, 'paused').length }),
		[jobs],
	);
	const shown = filter_jobs(jobs, filter);

	useEffect(() => {
		if (!showDeleted) return;
		cronApi.deleted().then(
			(result) => setDeleted(result.jobs),
			() => setDeleted([]),
		);
	}, [showDeleted, overview?.deletedCount]);

	const timezone = () => {
		const zone = browser_timezone();
		return zone || overview?.serverTimezone || 'UTC';
	};
	const create = (kind: CronKind) => setEditor(new_draft(kind, timezone(), overview?.defaultScript ?? ''));
	const edit = (job: CronJob) => setEditor(draft_from_job(job));
	const restore = async (job: CronJob) => {
		if ((await cron.restore(job)) !== null) setDeleted((current) => current?.filter((item) => item.id !== job.id) ?? null);
	};

	const scheduler = overview?.scheduler;
	const catchUp = overview?.catchUp;
	const scriptJobs = jobs.some((job) => job.kind === 'script');
	const limitReached = overview ? jobs.length >= overview.limits.jobs : false;

	const editorModal = editor && overview && (
		<JobEditor
			initial={editor}
			defaultScript={overview.defaultScript}
			node={overview.node}
			onSave={cron.save}
			onClose={() => setEditor(null)}
		/>
	);

	if (openJob !== null)
		return (
			<section className='cron-panel'>
				<JobDetail jobId={openJob} cron={cron} onBack={() => setOpenJob(null)} onEdit={edit} />
				{editorModal}
			</section>
		);

	return (
		<section className='cron-panel' aria-labelledby='cron-title'>
			<header className='cron-head'>
				<div>
					<p className='eyebrow'>Automation</p>
					<h2 id='cron-title'>Cron jobs</h2>
					{overview && (
						<p className='cron-meta'>
							{jobs.length} of {overview.limits.jobs} jobs · {overview.history.runs.toLocaleString()} runs kept (
							{formatBytes(overview.history.bytes)}), never deleted
						</p>
					)}
				</div>
				<div className='cron-head-actions'>
					<button
						type='button'
						className='icon-button sm ghost'
						aria-label='Refresh'
						data-tooltip='Refresh'
						onClick={() => void cron.refresh(true)}
						disabled={loading}>
						<RefreshCw size={15} aria-hidden='true' />
					</button>
					{overview && (
						<button type='button' className='button sm' onClick={() => setAlertsOpen(true)}>
							<Bell size={14} aria-hidden='true' />
							Alerts
							<span className={`badge ${overview.alerts.configured && overview.alerts.enabled ? 'success' : ''}`}>
								{overview.alerts.configured && overview.alerts.enabled ? 'On' : 'Off'}
							</span>
						</button>
					)}
					<button type='button' className='button sm primary' onClick={() => create('http')} disabled={!overview || limitReached}>
						<Plus size={14} aria-hidden='true' />
						New job
					</button>
				</div>
			</header>

			{error && (
				<div className='notice error' role='alert'>
					<span>{error}</span>
					<button className='button sm' type='button' onClick={() => void cron.refresh()}>
						Retry
					</button>
				</div>
			)}
			{scheduler === 'waiting' && (
				<p className='notice' role='status'>
					YouNode is handing over to a new server. Jobs start again in a moment, and nothing is lost.
				</p>
			)}
			{scheduler === 'disabled' && (
				<p className='notice warning' role='status'>
					Scheduling is turned off on this server (MYFOREVER_CRON=0). Jobs are kept but do not run.
				</p>
			)}
			{scheduler === 'stopped' && (
				<p className='notice error' role='alert'>
					The scheduler is not running. Restart YouNode to run jobs again.
				</p>
			)}
			{catchUp && dismissed !== catchUp.at && (
				<div className='notice cron-catchup' role='status'>
					<span>
						<strong>Back after downtime.</strong> {catchUp.jobs} job{catchUp.jobs === 1 ? '' : 's'} missed {catchUp.missed} run
						{catchUp.missed === 1 ? '' : 's'} while YouNode was off ({formatRelative(catchUp.at)}).{' '}
						{catchUp.queued
							? `${catchUp.queued} catch-up run${catchUp.queued === 1 ? ' was' : 's were'} queued${
									new Date(catchUp.startsAt).getTime() > Date.now() ? `, starting ${formatDateTime(catchUp.startsAt)}` : ''
								}.`
							: 'They were skipped, as those jobs ask.'}
					</span>
					<button type='button' className='icon-button sm ghost' aria-label='Dismiss' onClick={() => setDismissed(catchUp.at)}>
						<X size={14} aria-hidden='true' />
					</button>
				</div>
			)}
			{overview && !overview.node.available && scriptJobs && (
				<p className='notice warning'>{overview.node.message || 'JavaScript jobs need Node.js 20 or newer on this device.'}</p>
			)}

			{overview && (
				<QueuePanel overview={overview} busy={cron.busy} onCancel={(runId) => void cron.cancelRun(runId)} onOpenJob={setOpenJob} />
			)}

			{loading && !overview ? (
				<div className='cron-list' aria-busy='true' aria-label='Loading cron jobs'>
					{[0, 1, 2].map((index) => (
						<div key={index} className='skeleton cron-job-skeleton' />
					))}
				</div>
			) : overview && jobs.length === 0 ? (
				<div className='cron-empty'>
					<h3>Put this device to work while you sleep</h3>
					<p className='muted'>
						Jobs run on this device on a schedule, wait in a queue so an old phone never gets overloaded, and catch up after downtime.
					</p>
					<div className='cron-templates'>
						{TEMPLATES.map((template) => (
							<button key={template.kind} type='button' className='cron-template' onClick={() => create(template.kind)}>
								<template.icon size={18} aria-hidden='true' />
								<strong>{template.title}</strong>
								<span>{template.text}</span>
							</button>
						))}
					</div>
				</div>
			) : (
				overview && (
					<>
						<div className='cron-toolbar'>
							<div className='cron-filter' role='group' aria-label='Show jobs'>
								{(['all', 'failing', 'paused'] as JobFilter[]).map((value) => (
									<button
										key={value}
										type='button'
										className='button sm ghost'
										aria-pressed={filter === value && !showDeleted}
										onClick={() => {
											setFilter(value);
											setShowDeleted(false);
										}}>
										{value === 'all' ? 'All' : value === 'failing' ? 'Failing' : 'Paused'}
										<span className='cron-count'>{counts[value]}</span>
									</button>
								))}
								{overview.deletedCount > 0 && (
									<button type='button' className='button sm ghost' aria-pressed={showDeleted} onClick={() => setShowDeleted(true)}>
										Deleted<span className='cron-count'>{overview.deletedCount}</span>
									</button>
								)}
							</div>
						</div>
						<div className='cron-list'>
							{(showDeleted ? (deleted ?? []) : shown).map((job) => (
								<JobCard
									key={job.id}
									job={job}
									busy={cron.busy[job.id]}
									onOpen={(target) => setOpenJob(target.id)}
									onRunNow={(target) => void cron.runNow(target)}
									onPause={(target) => void cron.pause(target)}
									onResume={(target) => void cron.resume(target)}
									onRestore={(target) => void restore(target)}
								/>
							))}
							{!showDeleted && shown.length === 0 && <p className='muted cron-small'>No jobs match.</p>}
							{showDeleted && deleted?.length === 0 && <p className='muted cron-small'>No deleted jobs.</p>}
						</div>
					</>
				)
			)}

			{overview && (
				<p className='cron-foot'>
					Runs {overview.limits.workers} at a time and one script at a time, fewer when memory is low. Missed runs are caught up after
					downtime. Times use each job&apos;s timezone; this device is on {overview.serverTimezone}.
				</p>
			)}

			{editorModal}
			{alertsOpen && overview && (
				<AlertSettings alerts={overview.alerts} onClose={() => setAlertsOpen(false)} onSaved={() => void cron.refresh()} />
			)}
		</section>
	);
}
