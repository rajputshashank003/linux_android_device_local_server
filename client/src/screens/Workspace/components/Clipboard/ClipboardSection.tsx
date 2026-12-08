import { Copy, RefreshCw, Save } from 'lucide-react';
import { CLIPBOARD_MAX_BYTES } from '../../../../utils/api_request/clipboard';
import { formatBytes, formatDateTime, formatRelative } from '../../../../utils/format';
import useClipboard from '../../hooks/useClipboard';
import ClipboardHistory from './ClipboardHistory';

/** One shared text box for every signed-in device (legacy Shared Clipboard). */
export default function ClipboardSection(): React.JSX.Element {
	const clip = useClipboard();
	const save = (event: React.FormEvent) => {
		event.preventDefault();
		void clip.save();
	};
	const keys = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
		if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
			event.preventDefault();
			void clip.save();
		}
	};
	return (
		<div className='ws-clipboard-layout'>
			<form className='ws-clipboard card' onSubmit={save}>
				<div className='card-header'>
					<div>
						<h2>Shared clipboard</h2>
						<p className='muted ws-small'>Paste on one device, copy on another. Visible to everyone signed in.</p>
					</div>
					<span className='ws-small muted' title={clip.updated ? formatDateTime(clip.updated) : undefined}>
						{clip.dirty ? (
							<span className='badge warning'>Unsaved changes</span>
						) : clip.updated ? (
							`Updated ${formatRelative(clip.updated)}`
						) : (
							'Never updated'
						)}
					</span>
				</div>
				<div className='card-body ws-clipboard-body'>
					{clip.error && (
						<div className='notice error' role='alert'>
							<span>{clip.error}</span>
							<button className='button sm' type='button' onClick={() => void clip.reload()}>
								Retry
							</button>
						</div>
					)}
					<textarea
						ref={clip.field}
						className='textarea ws-clipboard-text'
						aria-label='Shared clipboard text'
						placeholder={clip.loading ? 'Loading…' : 'Type or paste text to share…'}
						value={clip.text}
						onChange={(event) => clip.setText(event.target.value)}
						onKeyDown={keys}
						spellCheck={false}
					/>
					<div className='ws-clipboard-foot'>
						<span className={clip.tooLong ? 'ws-small ws-over' : 'ws-small muted'} aria-live='polite'>
							{formatBytes(clip.bytes)} / {formatBytes(CLIPBOARD_MAX_BYTES)}
						</span>
						<div className='button-row'>
							<button className='button' type='button' onClick={() => void clip.reload()} disabled={clip.saving}>
								<RefreshCw aria-hidden='true' /> Reload
							</button>
							<button className='button' type='button' onClick={() => void clip.copy()}>
								<Copy aria-hidden='true' /> Copy to this device
							</button>
							<button className='button primary' type='submit' disabled={clip.saving || clip.tooLong} aria-label='Save shared clipboard'>
								{clip.saving ? <span className='spinner' aria-hidden='true' /> : <Save aria-hidden='true' />} Save
								<kbd className='kbd ws-hide-sm'>⌘↵</kbd>
							</button>
						</div>
					</div>
				</div>
			</form>
			<ClipboardHistory
				items={clip.history}
				busyId={clip.busyId}
				onRestore={(id) => void clip.restore(id)}
				onCopy={(id) => void clip.copyEntry(id)}
				onDelete={(id) => void clip.remove(id)}
				onClear={() => void clip.clearAll()}
			/>
		</div>
	);
}
