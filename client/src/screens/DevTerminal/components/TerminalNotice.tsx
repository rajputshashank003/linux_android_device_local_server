import { useDevTerminalContext } from '../context';

/** Connection states that need the user: busy or taken over by another tab, ended, sign-in, repeated failures. */
export default function TerminalNotice(): React.JSX.Element | null {
	const { socket, sessions } = useDevTerminalContext();
	const { status, message } = socket;
	const elsewhere = status === 'busy' || status === 'taken';
	if (!elsewhere && status !== 'ended' && status !== 'auth' && status !== 'error') return null;
	const newSession = () => void sessions.create();
	return (
		<div className='term-notices'>
			<div className={status === 'ended' ? 'notice' : elsewhere ? 'notice warning' : 'notice error'} role='alert'>
				<span>{message || 'The terminal is disconnected.'}</span>
				<div className='button-row'>
					{status === 'auth' && (
						<button type='button' className='button sm' onClick={() => window.location.reload()}>
							Reload
						</button>
					)}
					{elsewhere && (
						<button type='button' className='button accent sm' onClick={socket.takeOver}>
							{status === 'taken' ? 'Take back' : 'Take over'}
						</button>
					)}
					{status === 'error' && (
						<button type='button' className='button sm' onClick={socket.retry}>
							Retry
						</button>
					)}
					{(status === 'ended' || elsewhere) && (
						<button type='button' className='button sm' onClick={newSession} disabled={Boolean(sessions.action)}>
							New session
						</button>
					)}
				</div>
			</div>
		</div>
	);
}
