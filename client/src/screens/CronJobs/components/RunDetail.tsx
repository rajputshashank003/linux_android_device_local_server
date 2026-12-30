import { useEffect, useState } from 'react';
import Modal from '../../../components/Modal/Modal';
import { cronApi, type CronRun } from '../../../utils/api_request/cron';
import { formatDateTime } from '../../../utils/format';
import { format_ms, run_tone, STATUS_LABELS, TONE_BADGE, TRIGGER_LABELS } from '../helpers';

type Props = { runId: number; onClose: () => void; onCancel?: (runId: number) => void };

/** One run in full: times, attempts, HTTP status, the summary, the output (body excerpt or script log) and the error. */
export default function RunDetail({ runId, onClose, onCancel }: Props): React.JSX.Element {
	const [run, setRun] = useState<CronRun | null>(null);
	const [error, setError] = useState('');
	useEffect(() => {
		let alive = true;
		let timer: number | undefined;
		const load = () =>
			cronApi.run(runId).then(
				(next) => {
					if (!alive) return;
					setRun(next);
					// A run still going is re-read until it finishes.
					if (next.status === 'queued' || next.status === 'running') timer = window.setTimeout(load, 1500);
				},
				(cause: unknown) => alive && setError(cause instanceof Error ? cause.message : 'This run could not be loaded.'),
			);
		void load();
		return () => {
			alive = false;
			window.clearTimeout(timer);
		};
	}, [runId]);

	const rows: Array<[string, string]> = run
		? [
				['Trigger', TRIGGER_LABELS[run.trigger] ?? run.trigger],
				['Scheduled for', run.scheduledFor ? formatDateTime(run.scheduledFor) : '—'],
				['Queued', run.queuedAt ? formatDateTime(run.queuedAt) : '—'],
				['Started', run.startedAt ? formatDateTime(run.startedAt) : 'Not yet'],
				['Finished', run.finishedAt ? formatDateTime(run.finishedAt) : '—'],
				['Duration', format_ms(run.durationMs)],
				['Attempts', String(run.attempts)],
				['HTTP status', run.httpStatus ? String(run.httpStatus) : '—'],
			]
		: [];
	return (
		<Modal
			title={`Run #${runId}`}
			onClose={onClose}
			width={720}
			footer={
				<>
					{run?.status === 'queued' && onCancel && (
						<button type='button' className='button' onClick={() => onCancel(runId)}>
							Remove from queue
						</button>
					)}
					<button type='button' className='button primary' onClick={onClose}>
						Done
					</button>
				</>
			}>
			{error && (
				<p className='notice error' role='alert'>
					{error}
				</p>
			)}
			{!run && !error && <div className='skeleton cron-run-skeleton' aria-busy='true' aria-label='Loading run' />}
			{run && (
				<div className='cron-run'>
					<p className='cron-run-summary'>
						<span className={`badge ${TONE_BADGE[run_tone(run.status)]}`}>{STATUS_LABELS[run.status] ?? run.status}</span>
						<span>{run.summary}</span>
					</p>
					<dl className='cron-facts'>
						{rows.map(([label, value]) => (
							<div key={label}>
								<dt>{label}</dt>
								<dd>{value}</dd>
							</div>
						))}
					</dl>
					{run.error && (
						<section>
							<h3 className='cron-subhead'>Error</h3>
							<pre className='cron-output error'>{run.error}</pre>
						</section>
					)}
					{run.output ? (
						<section>
							<h3 className='cron-subhead'>Output</h3>
							<pre className='cron-output'>{run.output}</pre>
						</section>
					) : (
						run.finishedAt && <p className='muted cron-small'>No output was kept for this run.</p>
					)}
				</div>
			)}
		</Modal>
	);
}
