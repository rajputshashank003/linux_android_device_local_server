import { useCallback } from 'react';
import { toast } from 'react-hot-toast';
import { useAgenticContext } from '../context';
import { usePillTabs } from '../../../components/PillTabs/usePillTabs';
import { eventLine } from '../helpers';
import ActivityFilters from './ActivityFilters';
import ActivityRow from './ActivityRow';

/** Live agent activity: overview timeline for the current request and a filterable log view. */
export default function ActivityPanel(): React.JSX.Element {
	const { activity, sending } = useAgenticContext();
	const overview = activity.view === 'overview';
	const tabsRef = usePillTabs(activity.view);
	const rows = overview ? activity.overview : activity.visible;
	const copy = useCallback(async () => {
		try {
			await navigator.clipboard.writeText(activity.visible.map(eventLine).join('\n'));
			toast.success('Visible logs copied.');
		} catch {
			toast.error('Clipboard access is unavailable; select the logs to copy.');
		}
	}, [activity.visible]);
	return (
		<section className='agentic-activity' aria-label='Agent activity'>
			<div className='agentic-activity-head'>
				<div ref={tabsRef} className='pill-tabs' role='tablist' aria-label='Activity view'>
					<button type='button' role='tab' aria-selected={overview} onClick={() => activity.setView('overview')}>
						Overview
					</button>
					<button type='button' role='tab' aria-selected={!overview} onClick={() => activity.setView('logs')}>
						Logs
					</button>
				</div>
				<p className='agentic-activity-status' data-state={activity.connection.state} role='status'>
					{activity.connection.state === 'error'
						? activity.connection.message
						: sending
							? `Working · ${activity.elapsed ?? 0}s`
							: activity.connection.state === 'connected'
								? `Connected${activity.retained != null ? ` · ${activity.retained} recent events` : ''}`
								: activity.connection.message}
				</p>
			</div>
			{!overview && <ActivityFilters onCopy={() => void copy()} />}
			<ol className='agentic-timeline' data-view={activity.view}>
				{rows.map((event) => (
					<ActivityRow key={event.id} event={event} detailed={!overview} />
				))}
				{!rows.length && (
					<li className='agentic-timeline-empty'>
						{activity.connection.state !== 'connected'
							? 'Waiting to connect to the activity endpoint…'
							: overview
								? 'Agent ready · waiting for your message'
								: 'No events match these filters.'}
					</li>
				)}
			</ol>
		</section>
	);
}
