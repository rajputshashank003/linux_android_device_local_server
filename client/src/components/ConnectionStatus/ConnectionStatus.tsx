import { useSyncExternalStore } from 'react';
import { CloudOff, WifiOff } from 'lucide-react';
import { connection_state, subscribe_connection } from '../../utils/connection_state';
import './ConnectionStatus.css';

const LABELS = { offline: 'Offline', unreachable: 'Reconnecting…' } as const;

/** Small header pill, shown only while the browser is offline or the server cannot be reached. */
export default function ConnectionStatus(): React.JSX.Element | null {
	const state = useSyncExternalStore(subscribe_connection, connection_state, connection_state);
	if (state === 'online') return null;
	const Icon = state === 'offline' ? WifiOff : CloudOff;
	return (
		<span
			className='connection-status'
			data-state={state}
			role='status'
			title={state === 'offline' ? 'This device is offline.' : 'The server is not answering. Retrying automatically.'}>
			<Icon aria-hidden='true' />
			<span>{LABELS[state]}</span>
		</span>
	);
}
