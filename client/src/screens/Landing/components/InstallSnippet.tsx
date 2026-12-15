import { Check, Copy } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { INSTALL_COMMAND } from '../helpers';

type CopyState = 'idle' | 'copied' | 'failed';

const RESET_MS = 2000;

export default function InstallSnippet(): React.JSX.Element {
	const [state, setState] = useState<CopyState>('idle');
	const timer = useRef<number | undefined>(undefined);

	useEffect(() => () => window.clearTimeout(timer.current), []);

	const copy = useCallback(async () => {
		window.clearTimeout(timer.current);
		try {
			if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
			await navigator.clipboard.writeText(INSTALL_COMMAND);
			setState('copied');
		} catch {
			setState('failed');
		}
		timer.current = window.setTimeout(() => setState('idle'), RESET_MS);
	}, []);

	const label = state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : 'Copy';

	return (
		<div className='land-snippet'>
			<span className='land-snippet-prompt' aria-hidden='true'>
				$
			</span>
			<code className='land-snippet-code' tabIndex={0} aria-label='Install command'>
				{INSTALL_COMMAND}
			</code>
			<button
				className='icon-button ghost sm land-snippet-copy'
				type='button'
				onClick={copy}
				aria-label='Copy install command'
				data-tooltip='Copy install command'
				data-state={state}>
				{state === 'copied' ? <Check aria-hidden='true' /> : <Copy aria-hidden='true' />}
			</button>
			<span className='land-sr-only' role='status' aria-live='polite'>
				{state === 'idle' ? '' : label}
			</span>
		</div>
	);
}
