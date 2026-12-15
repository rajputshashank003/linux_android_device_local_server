import { useRef, useState } from 'react';
import { ClipboardPaste, Copy, Ellipsis, Folder, FolderInput, Pencil, Pin, Trash2 } from 'lucide-react';
import { CLIPBOARD_MAX_TITLE, type ClipboardFolder, type ClipboardItem } from '../../../../utils/api_request/clipboard';
import { formatBytes, formatDateTime, formatRelative } from '../../../../utils/format';
import { displayTitle, entryName } from '../../helpers/clipboard';
import ClipboardMenu from './ClipboardMenu';
import Highlight from './Highlight';
import { moveEntries } from './moveMenu';

type Props = {
	item: ClipboardItem;
	query: string;
	folders: ClipboardFolder[];
	onCopy: (item: ClipboardItem) => void;
	onTogglePin: (item: ClipboardItem) => void;
	onRename: (item: ClipboardItem, title: string) => void;
	onMove: (item: ClipboardItem, folderId: number | null) => void;
	onMoveToNewFolder: (item: ClipboardItem) => void;
	onRestore: (item: ClipboardItem) => void;
	onDelete: (item: ClipboardItem) => void;
	onToggleSelect: (id: number) => void;

	current?: boolean;
	showFolder?: boolean;
	busy?: boolean;
	selecting?: boolean;
	selected?: boolean;
};

/** One saved entry: title, preview, meta and actions. The title can be edited inline. */
export default function ClipboardEntryCard(props: Props): React.JSX.Element {
	const { item, query, folders, current, showFolder, busy, selecting, selected } = props;
	const [editing, setEditing] = useState(false);
	const [draft, setDraft] = useState('');
	const finished = useRef(false);
	const copyButton = useRef<HTMLButtonElement>(null);
	const name = entryName(item);
	const title = displayTitle(item);

	const startEditing = () => {
		finished.current = false;
		setDraft(item.title || item.autoTitle);
		setEditing(true);
	};
	const finishEditing = (save: boolean) => {
		if (finished.current) return;
		finished.current = true;
		setEditing(false);
		// An empty title (or the unchanged automatic one) means "use the automatic title".
		const next = draft.trim() === item.autoTitle && !item.title ? '' : draft.trim();
		if (save && next !== item.title) props.onRename(item, next);
		window.setTimeout(() => copyButton.current?.focus(), 0);
	};
	const onTitleKey = (event: React.KeyboardEvent<HTMLInputElement>) => {
		if (event.key === 'Enter') {
			event.preventDefault();
			finishEditing(true);
		} else if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			finishEditing(false);
		}
	};
	const onCardClick = (event: React.MouseEvent) => {
		if (selecting && !(event.target as HTMLElement).closest('input, button, a')) props.onToggleSelect(item.id);
	};

	const menu = [
		{ key: 'title', label: item.title ? 'Edit title' : 'Add title', icon: Pencil, run: startEditing },
		{
			key: 'move',
			label: 'Move to…',
			icon: FolderInput,
			submenu: moveEntries({
				folders,
				currentFolderId: item.folderId,
				onMove: (folderId) => props.onMove(item, folderId),
				onNewFolder: () => props.onMoveToNewFolder(item),
			}),
		},
		{ key: 'restore', label: 'Restore to editor', icon: ClipboardPaste, run: () => props.onRestore(item) },
		{ key: 'delete', label: 'Delete', icon: Trash2, danger: true, run: () => props.onDelete(item) },
	];

	const classes = ['ws-clip-item', selecting && 'is-selecting', selected && 'is-selected', item.pinned && 'is-pinned']
		.filter(Boolean)
		.join(' ');
	return (
		<li className={classes} aria-busy={busy} onClick={onCardClick}>
			{selecting && (
				<input
					type='checkbox'
					className='ws-clip-check'
					aria-label={`Select ${name}`}
					checked={Boolean(selected)}
					onChange={() => props.onToggleSelect(item.id)}
				/>
			)}
			<div className='ws-clip-main'>
				<div className='ws-clip-head'>
					{editing ? (
						<input
							className='input ws-clip-title-input'
							aria-label={`Title for ${name}`}
							value={draft}
							maxLength={CLIPBOARD_MAX_TITLE}
							placeholder={item.autoTitle || 'Untitled'}
							autoFocus
							onChange={(event) => setDraft(event.target.value)}
							onKeyDown={onTitleKey}
							onBlur={() => finishEditing(true)}
						/>
					) : (
						<h3 className={item.title ? 'ws-clip-title' : 'ws-clip-title is-auto'} title={item.title ? undefined : 'Automatic title'}>
							{title ? <Highlight text={title} query={query} /> : 'Untitled'}
						</h3>
					)}
					{current && <span className='badge success'>Current</span>}
				</div>
				<pre className='ws-clip-preview'>
					{item.previewStart > 0 && <span className='ws-clip-ellipsis'>…</span>}
					{item.preview ? <Highlight text={item.preview} query={query} /> : <span className='muted'>(empty)</span>}
					{item.truncated && <span className='ws-clip-ellipsis'>…</span>}
				</pre>
				<div className='ws-clip-meta'>
					{item.pinned && (
						<span className='ws-clip-pinned' title='Pinned'>
							<Pin aria-hidden='true' />
							<span className='ws-sr-only'>Pinned</span>
						</span>
					)}
					<time dateTime={item.created ?? undefined} title={item.created ? formatDateTime(item.created) : undefined}>
						{item.created ? formatRelative(item.created) : 'Unknown time'}
					</time>
					<span>{formatBytes(item.size)}</span>
					{item.lines > 1 && <span>{item.lines.toLocaleString()} lines</span>}
					{showFolder && item.folderName && (
						<span className='ws-clip-chip'>
							<Folder aria-hidden='true' />
							<Highlight text={item.folderName} query={query} />
						</span>
					)}
				</div>
			</div>
			{!selecting && (
				<div className='ws-clip-actions'>
					<button
						ref={copyButton}
						className='icon-button ghost sm'
						type='button'
						aria-label={`Copy ${name}`}
						data-tooltip='Copy to this device'
						disabled={busy}
						onClick={() => props.onCopy(item)}>
						<Copy aria-hidden='true' />
					</button>
					<button
						className={item.pinned ? 'icon-button ghost sm ws-clip-pin is-on' : 'icon-button ghost sm ws-clip-pin'}
						type='button'
						aria-label={`Pin ${name}`}
						aria-pressed={item.pinned}
						data-tooltip={item.pinned ? 'Unpin' : 'Pin to top'}
						disabled={busy}
						onClick={() => props.onTogglePin(item)}>
						<Pin aria-hidden='true' />
					</button>
					<ClipboardMenu
						label={`Actions for ${name}`}
						triggerLabel={`More actions for ${name}`}
						trigger={<Ellipsis aria-hidden='true' />}
						entries={menu}
						disabled={busy}
					/>
				</div>
			)}
		</li>
	);
}
