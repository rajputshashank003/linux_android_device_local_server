import { Activity, History, MemoryStick } from 'lucide-react';
import { useAgenticContext } from '../context';
import { eventState } from '../helpers';

/** Top bar: History drawer pill (mobile), conversation title, RAM meter toggle and Activity toggle. */
export default function ChatHeader(): React.JSX.Element {
	const { conversations, activity, memory, ui, sending } = useAgenticContext();
	const title = conversations.list.find((entry) => entry.id === conversations.activeId)?.title ?? 'New chat';
	const percent = memory.snapshot?.system?.usagePercent;
	const state = sending
		? 'working'
		: activity.connection.state === 'error'
			? 'error'
			: activity.latest
				? eventState(activity.latest)
				: 'idle';
	return (
		<header className='agentic-header'>
			<button
				type='button'
				className='agentic-pill agentic-history-toggle'
				aria-expanded={ui.sidebarOpen}
				onClick={() => ui.setSidebarOpen(!ui.sidebarOpen)}>
				<History aria-hidden='true' />
				History
			</button>
			<p className='agentic-title' title={title}>
				{title}
			</p>
			<div className='agentic-header-actions'>
				<button
					type='button'
					className='agentic-pill'
					aria-expanded={ui.memoryOpen}
					aria-label={`RAM ${percent != null ? `${Math.round(percent)}% used` : 'unavailable'}`}
					onClick={() => ui.setMemoryOpen(!ui.memoryOpen)}>
					<MemoryStick aria-hidden='true' />
					<span className='mono'>RAM {percent != null ? `${Math.round(percent)}%` : '—'}</span>
				</button>
				<button type='button' className='agentic-pill' aria-expanded={ui.activityOpen} onClick={() => ui.setActivityOpen(!ui.activityOpen)}>
					<span className='agentic-state-dot' data-state={state} aria-hidden='true' />
					<Activity aria-hidden='true' />
					Activity
					{activity.elapsed !== null && <span className='mono agentic-elapsed'>{activity.elapsed}s</span>}
				</button>
			</div>
		</header>
	);
}
