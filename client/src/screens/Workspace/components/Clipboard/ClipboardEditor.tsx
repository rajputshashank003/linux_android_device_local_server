import { Copy, Eraser, RefreshCw, Save } from 'lucide-react';
import toast from 'react-hot-toast';
import { CLIPBOARD_MAX_BYTES } from '../../../../utils/api_request/clipboard';
import { formatBytes, formatDateTime, formatRelative } from '../../../../utils/format';
import type useClipboard from '../../hooks/useClipboard';

type Props = {
	clip: ReturnType<typeof useClipboard>;
};

/** The shared text box: save (also ⌘/Ctrl+Enter), reload, copy to this device and clear. */
export default function ClipboardEditor({ clip }: Props): React.JSX.Element {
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
	const clear = () => {
		const previous = clip.clear();
		toast(
			(shown) => (
				<span className='ws-clip-toast'>
					Text box cleared
					<button
						type='button'
						className='button sm'
						onClick={() => {
							toast.dismiss(shown.id);
							// Only undo into an empty box, so nothing typed since is lost.
							if (!clip.field.current?.value) clip.restoreText(previous);
						}}>
						Undo
					</button>
				</span>
			),
			{ id: 'clipboard-cleared', duration: 5000 },
		);
	};
	return (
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
						<button
							className='button ghost'
							type='button'
							onClick={clear}
							disabled={!clip.text}
							data-tooltip='Empty the text box (not saved until you save)'>
							<Eraser aria-hidden='true' /> Clear
						</button>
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
	);
}
