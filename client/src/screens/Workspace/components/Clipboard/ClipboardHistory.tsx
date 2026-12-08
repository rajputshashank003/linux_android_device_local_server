import { ClipboardPaste, Copy, History, Trash2 } from 'lucide-react';
import { useDialog } from '../../../../components/Dialog/DialogContext';
import type { ClipboardHistoryItem } from '../../../../utils/api_request/clipboard';
import { formatBytes, formatDateTime, formatRelative } from '../../../../utils/format';

type Props = {
	items: ClipboardHistoryItem[];
	busyId: number | null;
	onRestore: (id: number) => void;
	onCopy: (id: number) => void;
	onDelete: (id: number) => void;
	onClear: () => void;
};

/** A short, distinct accessible name for an entry: its first non-empty line. */
export function entryName(item: ClipboardHistoryItem): string {
	const line = item.preview.split('\n').find((part) => part.trim()) ?? '';
	const text = line.trim();
	if (!text) return 'empty entry';
	return `“${text.length > 40 ? `${text.slice(0, 40)}…` : text}”`;
}

/** Saved clipboard entries, newest first. The top entry is what every device sees now. */
export default function ClipboardHistory({ items, busyId, onRestore, onCopy, onDelete, onClear }: Props): React.JSX.Element {
	const dialog = useDialog();
	const clear = async () => {
		const ok = await dialog.confirm({
			title: 'Clear clipboard history?',
			message: `This permanently deletes ${items.length === 1 ? 'the saved entry' : `all ${items.length} saved entries`}, including the current one.`,
			confirmLabel: 'Clear history',
			danger: true,
		});
		if (ok) onClear();
	};
	return (
		<section className='ws-cliphist card' aria-labelledby='ws-cliphist-title'>
			<div className='card-header'>
				<div>
					<h2 id='ws-cliphist-title'>History</h2>
					<p className='muted ws-small'>Saved on this server. The newest entry is the shared clipboard.</p>
				</div>
				{items.length > 0 && (
					<button className='button ghost sm' type='button' onClick={() => void clear()}>
						<Trash2 aria-hidden='true' /> Clear all
					</button>
				)}
			</div>
			{items.length === 0 ? (
				<div className='empty-state ws-cliphist-empty'>
					<History aria-hidden='true' />
					<p>Nothing saved yet. Saved text appears here.</p>
				</div>
			) : (
				<ul className='ws-cliphist-list'>
					{items.map((item, index) => (
						<li key={item.id} className='ws-cliphist-item' aria-busy={busyId === item.id}>
							<div className='ws-cliphist-meta'>
								{index === 0 && <span className='badge success'>Current</span>}
								<time dateTime={item.created ?? undefined} title={item.created ? formatDateTime(item.created) : undefined}>
									{item.created ? formatRelative(item.created) : 'Unknown time'}
								</time>
								<span>{formatBytes(item.size)}</span>
								{item.lines > 1 && <span>{item.lines.toLocaleString()} lines</span>}
							</div>
							<pre className='ws-cliphist-preview'>
								{item.preview || <span className='muted'>(empty)</span>}
								{item.truncated && '…'}
							</pre>
							<div className='ws-cliphist-actions'>
								<button
									className='icon-button'
									type='button'
									aria-label={`Copy ${entryName(item)}`}
									title='Copy to this device'
									disabled={busyId === item.id}
									onClick={() => onCopy(item.id)}>
									<Copy aria-hidden='true' />
								</button>
								{index > 0 && (
									<button
										className='icon-button'
										type='button'
										aria-label={`Restore ${entryName(item)}`}
										title='Put back in the editor'
										disabled={busyId === item.id}
										onClick={() => onRestore(item.id)}>
										<ClipboardPaste aria-hidden='true' />
									</button>
								)}
								<button
									className='icon-button danger'
									type='button'
									aria-label={`Delete ${entryName(item)}`}
									title='Delete'
									disabled={busyId === item.id}
									onClick={() => onDelete(item.id)}>
									<Trash2 aria-hidden='true' />
								</button>
							</div>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
