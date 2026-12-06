import { useMemo, useState } from 'react';
export default function useDevTerminal() {
	const [connection, setConnection] = useState('IDLE'),
		[session, setSession] = useState(''),
		[cwd, setCwd] = useState(''),
		[error, setError] = useState('');
	return useMemo(
		() => ({ connection, setConnection, session, setSession, cwd, setCwd, error, setError }),
		[connection, session, cwd, error],
	);
}
