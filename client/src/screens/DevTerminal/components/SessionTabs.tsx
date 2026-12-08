import { Plus } from 'lucide-react';
import { useDevTerminalContext } from '../context';
import { sessionLabel, shortenCwd } from '../helpers';

/** Session pills with status dots and "+ New" (legacy session select). */
export default function SessionTabs(): React.JSX.Element {
	const { sessions, socket } = useDevTerminalContext();
	const { service } = sessions;
	const atLimit = Boolean(service && sessions.sessions.length >= service.maximumSessions);
	const blocked = Boolean(service?.memoryPressure);
	const newTitle = blocked ? 'Low memory: new shells are paused' : atLimit ? 'Session limit reached' : 'Start a new shell';
	return (
		<div className='term-tabs'>
			<div className='term-tab-list' role='tablist' aria-label='Terminal sessions'>
				{sessions.sessions.map((item, index) => {
					const active = item.id === sessions.activeId;
					const tone = active ? (socket.status === 'connected' ? 'live' : 'pending') : item.connected ? 'elsewhere' : 'idle';
					const state = active ? socket.status : item.connected ? 'open in another tab' : 'detached';
					return (
						<button
							key={item.id}
							type='button'
							role='tab'
							className='term-tab'
							aria-selected={active}
							title={`${shortenCwd(item.cwd) || 'Shell'} · ${state}`}
							disabled={Boolean(sessions.action)}
							onClick={() => sessions.select(item.id)}>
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
				title={newTitle}
				aria-label='New session'>
				<Plus size={14} aria-hidden='true' />
				<span>{sessions.action === 'create' ? 'Starting…' : 'New'}</span>
			</button>
		</div>
	);
}
