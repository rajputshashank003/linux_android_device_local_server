import { useCallback, useState } from 'react';
import { toast } from 'react-hot-toast';
import Modal from '../../../components/Modal/Modal';
import { useAgentContext } from '../context';

/** Local inference log viewer (replaces the legacy window.alert dump). */
export default function LogsModal(): React.JSX.Element | null {
	const { localModel } = useAgentContext();
	const [copied, setCopied] = useState(false);
	const lines = localModel.logs;
	const copy = useCallback(async () => {
		try {
			await navigator.clipboard.writeText((lines ?? []).join('\n'));
			setCopied(true);
			window.setTimeout(() => setCopied(false), 1200);
		} catch {
			toast.error('Clipboard access is unavailable; select the log text to copy.');
		}
	}, [lines]);
	if (!lines) return null;
	return (
		<Modal
			title='Local inference logs'
			onClose={localModel.closeLogs}
			width={760}
			footer={
				<div className='button-row'>
					<button
						type='button'
						className='button ghost'
						onClick={() => void localModel.openLogs()}
						disabled={localModel.pending === 'logs'}>
						Refresh
					</button>
					<button type='button' className='button ghost' onClick={() => void copy()} disabled={!lines.length}>
						{copied ? 'Copied' : 'Copy'}
					</button>
					<button type='button' className='button primary' onClick={localModel.closeLogs}>
						Close
					</button>
				</div>
			}>
			{lines.length ? (
				<pre className='data-view agent-logs' tabIndex={0} aria-label='Log output'>
					{lines.join('\n')}
				</pre>
			) : (
				<div className='empty-state'>
					<strong>No local inference logs yet.</strong>
					<p>Logs appear after a model is loaded or a request runs.</p>
				</div>
			)}
		</Modal>
	);
}
