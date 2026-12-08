import { useDevTerminalContext } from '../context';

/** Connection states that need the user: busy elsewhere, ended, sign-in, repeated failures; plus low memory. */
export default function TerminalNotice(): React.JSX.Element | null {
	const { socket, sessions } = useDevTerminalContext();
	const lowMemory = Boolean(sessions.service?.memoryPressure);
	const { status, message } = socket;
	const blocking = status === 'busy' || status === 'ended' || status === 'auth' || status === 'error';
	if (!blocking && !lowMemory) return null;
	return (
		<div className='term-notices'>
			{lowMemory && (
				<div className='notice warning' role='status'>
					<span>Available memory is below the 128 MiB safety threshold, so new shells are paused. Existing shells keep running.</span>
				</div>
			)}
			{blocking && (
				<div className={status === 'ended' ? 'notice' : 'notice error'} role='alert'>
					<span>{message || 'The terminal is disconnected.'}</span>
					<div className='button-row'>
						{status === 'auth' && (
							<button type='button' className='button sm' onClick={() => window.location.reload()}>
								Reload
							</button>
						)}
						{(status === 'busy' || status === 'error') && (
							<button type='button' className='button sm' onClick={socket.retry}>
								Retry
							</button>
						)}
						{(status === 'ended' || status === 'busy') && (
							<button type='button' className='button sm' onClick={() => void sessions.create()} disabled={Boolean(sessions.action)}>
								New session
							</button>
						)}
					</div>
				</div>
			)}
		</div>
	);
}
