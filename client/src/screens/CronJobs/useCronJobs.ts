import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { cronApi, type CronDraft, type CronJob, type CronOverview } from '../../utils/api_request/cron';
import usePolling from '../System/usePolling';

/** Fast while something is running or queued (so the queue strip moves), slow when idle. */
export const POLL_BUSY_MS = 2_000;
export const POLL_IDLE_MS = 10_000;

const message_of = (cause: unknown, fallback: string) => (cause instanceof Error && cause.message ? cause.message : fallback);

export type CronJobsState = ReturnType<typeof useCronJobs>;

/** The Cron Jobs overview (jobs, queue, scheduler, alerts) with polling and the actions that change it. */
export default function useCronJobs() {
	const [overview, setOverview] = useState<CronOverview | null>(null);
	const [error, setError] = useState('');
	const [loading, setLoading] = useState(true);
	const [busy, setBusy] = useState<Record<number, boolean>>({});
	const alive = useRef(true);
	useEffect(
		() => () => {
			alive.current = false;
		},
		[],
	);

	const refresh = useCallback(async (refreshNode = false) => {
		try {
			const next = await cronApi.overview(refreshNode);
			if (!alive.current) return;
			setOverview(next);
			setError('');
		} catch (cause) {
			if (alive.current) setError(message_of(cause, 'Cron jobs are unavailable.'));
		} finally {
			if (alive.current) setLoading(false);
		}
	}, []);

	useEffect(() => {
		void refresh();
	}, [refresh]);
	const active = Boolean(overview && (overview.queue.running.length || overview.queue.queuedCount));
	usePolling(() => void refresh(), active ? POLL_BUSY_MS : POLL_IDLE_MS, true);

	/** Runs an action for one job, shows a toast and refreshes. Resolves to the result, or null when it failed. */
	const act = useCallback(
		async <T>(id: number, run: () => Promise<T>, success?: string): Promise<T | null> => {
			setBusy((current) => ({ ...current, [id]: true }));
			try {
				const result = await run();
				if (success) toast.success(success);
				await refresh();
				return result;
			} catch (cause) {
				toast.error(message_of(cause, 'That did not work.'));
				return null;
			} finally {
				if (alive.current) setBusy((current) => ({ ...current, [id]: false }));
			}
		},
		[refresh],
	);

	const runNow = (job: CronJob) => act(job.id, () => cronApi.runNow(job.id), `${job.name} is queued to run.`);
	const pause = (job: CronJob) => act(job.id, () => cronApi.setState(job.id, 'pause'), `${job.name} is paused.`);
	const resume = (job: CronJob) => act(job.id, () => cronApi.setState(job.id, 'resume'), `${job.name} is back on schedule.`);
	const restore = (job: CronJob) => act(job.id, () => cronApi.setState(job.id, 'restore'), `${job.name} is restored (paused).`);
	const remove = (job: CronJob) => act(job.id, () => cronApi.remove(job.id), `${job.name} is deleted. Its history is kept.`);
	const cancelRun = (runId: number) => act(-runId, () => cronApi.cancelRun(runId), 'Removed from the queue.');
	const save = async (draft: CronDraft): Promise<CronJob> => {
		const saved = draft.id ? await cronApi.update(draft.id, draft) : await cronApi.create(draft);
		toast.success(draft.id ? 'Saved.' : `${saved.name} is scheduled.`);
		await refresh();
		return saved;
	};

	return { overview, error, loading, busy, refresh, runNow, pause, resume, restore, remove, cancelRun, save };
}
