import { CircleAlert, CircleCheck, Circle, Loader2, TriangleAlert } from 'lucide-react';
import type { ActivityEvent } from '../../../utils/api_request/agent';
import { eventState } from '../helpers';

const ICONS = { success: CircleCheck, error: CircleAlert, warning: TriangleAlert, working: Loader2 } as const;

const stamp = (event: ActivityEvent) => {
	const date = event.timestamp ? new Date(event.timestamp) : new Date((event.time ?? 0) * 1000);
	return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
};

/** One activity event. Events never carry prompt or answer text (agent_activity.record). */
export default function ActivityRow({ event, detailed }: { event: ActivityEvent; detailed: boolean }): React.JSX.Element {
	const state = eventState(event);
	const Icon = ICONS[state as keyof typeof ICONS] ?? Circle;
	const metadata = event.metadata && Object.keys(event.metadata).length ? event.metadata : null;
	return (
		<li className='agentic-event' data-state={state}>
			<Icon aria-hidden='true' className='agentic-event-icon' />
			<div className='agentic-event-body'>
				<p>{event.message}</p>
				<p className='agentic-event-meta mono'>
					<time>{stamp(event)}</time>
					{detailed &&
						` · ${event.level ?? 'INFO'} · ${String(event.source ?? 'app').toUpperCase()}${event.stage ? ` · ${event.stage}` : ''}`}
				</p>
				{detailed && metadata && (
					<details className='agentic-event-details'>
						<summary>Details</summary>
						<pre className='data-view'>{JSON.stringify(metadata, null, 2)}</pre>
					</details>
				)}
			</div>
		</li>
	);
}
