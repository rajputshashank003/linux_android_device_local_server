import { Plus } from 'lucide-react';
import { useDevTerminalContext, useTerminalPageContext } from '../context';
import { sessionLabel, shortenCwd } from '../helpers';
import { otherPane } from '../useSessions';

/** Session pills with status dots and "+ New". A shell shown in the other pane is marked and jumps to that pane. */
export default function SessionTabs(): React.JSX.Element {
	const { sessions, socket, pane } = useDevTerminalContext();
	const { focusPane } = useTerminalPageContext();
	const { service } = sessions;
	const atLimit = Boolean(service && sessions.sessions.length >= service.maximumSessions);
	const blocked = Boolean(service?.memoryPressure);
	const newTitle = blocked ? 'Low memory: new shells are paused' : atLimit ? 'Session limit reached' : 'Start a new shell';
	return (
		<div className='term-tabs'>
			<div className='term-tab-list' role='tablist' aria-label='Terminal sessions'>
				{sessions.sessions.map((item, index) => {
					const active = item.id === sessions.activeId;
					const inOtherPane = !active && item.id === sessions.otherId;
					const tone = active
						? socket.status === 'connected'
							? 'live'
							: 'pending'
						: inOtherPane
							? 'other'
							: item.connected
								? 'elsewhere'
								: 'idle';
					const state = active
						? socket.status
						: inOtherPane
							? 'shown in the other pane'
							: item.connected
								? 'open in another tab'
								: 'detached';
					const choose = () => (inOtherPane ? focusPane(otherPane(pane)) : sessions.select(item.id));
					return (
						<button
							key={item.id}
							type='button'
							role='tab'
							className='term-tab'
							aria-selected={active}
							data-other-pane={inOtherPane ? 'true' : undefined}
							data-tooltip={`${shortenCwd(item.cwd) || 'Shell'} · ${state}`}
							disabled={Boolean(sessions.action)}
							onClick={choose}>
							<span className={`term-dot ${tone}`} aria-hidden='true' />
							<span className='term-tab-label'>{sessionLabel(index, item.cwd)}</span>
						</button>
					);
				})}
			</div>
			<button
				type='button'
				className='term-new'
				onClick={() => void sessions.create()}
				disabled={Boolean(sessions.action) || atLimit || blocked}
				data-tooltip={newTitle}
				aria-label='New session'>
				<Plus size={14} aria-hidden='true' />
				<span>{sessions.action === 'create' ? 'Starting…' : 'New'}</span>
			</button>
		</div>
	);
}
