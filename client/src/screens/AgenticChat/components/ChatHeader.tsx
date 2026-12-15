import { Activity, Cpu, History, MemoryStick } from 'lucide-react';
import { useAgenticContext } from '../context';
import { eventState } from '../helpers';

/** Top bar: History drawer pill (mobile), conversation title, Model manager, RAM meter and Activity toggles. */
export default function ChatHeader(): React.JSX.Element {
	const { conversations, activity, memory, ui, sending, models } = useAgenticContext();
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
				data-tooltip='Earlier chats'
				onClick={() => ui.setSidebarOpen(!ui.sidebarOpen)}>
				<History aria-hidden='true' />
				<span className='agentic-pill-label'>History</span>
			</button>
			<p className='agentic-title' title={title}>
				{title}
			</p>
			<div className='agentic-header-actions'>
				<button
					type='button'
					className='agentic-pill'
					aria-expanded={ui.modelOpen}
					aria-label={`Model manager: ${models.readiness.label}`}
					data-tooltip='Load, unload or download the model'
					onClick={() => ui.setModelOpen(!ui.modelOpen)}>
					<span className='agentic-state-dot' data-state={models.readiness.state} aria-hidden='true' />
					<Cpu aria-hidden='true' />
					<span className='agentic-pill-label'>Model</span>
				</button>
				<button
					type='button'
					className='agentic-pill'
					aria-expanded={ui.memoryOpen}
					aria-label={`RAM ${percent != null ? `${Math.round(percent)}% used` : 'unavailable'}`}
					data-tooltip='Memory use and what is loaded'
					onClick={() => ui.setMemoryOpen(!ui.memoryOpen)}>
					<MemoryStick aria-hidden='true' />
					<span className='mono'>RAM {percent != null ? `${Math.round(percent)}%` : '—'}</span>
				</button>
				<button
					type='button'
					className='agentic-pill'
					aria-expanded={ui.activityOpen}
					data-tooltip='What the agent is doing'
					onClick={() => ui.setActivityOpen(!ui.activityOpen)}>
					<span className='agentic-state-dot' data-state={state} aria-hidden='true' />
					<Activity aria-hidden='true' />
					<span className='agentic-pill-label'>Activity</span>
					{activity.elapsed !== null && <span className='mono agentic-elapsed'>{activity.elapsed}s</span>}
				</button>
			</div>
		</header>
	);
}
