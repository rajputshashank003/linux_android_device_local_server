import { FolderInput, Pin, PinOff, Trash2, X } from 'lucide-react';
import { useDialog } from '../../../../components/Dialog/DialogContext';
import type { ClipboardFolder } from '../../../../utils/api_request/clipboard';
import ClipboardMenu from './ClipboardMenu';
import { moveEntries } from './moveMenu';

type Props = {
	count: number;
	visible: number;
	folders: ClipboardFolder[];
	onSelectAll: () => void;
	onClearSelection: () => void;
	onMove: (folderId: number | null) => void;
	onMoveToNewFolder: () => void;
	onPin: (pinned: boolean) => void;
	onDelete: () => void;
	onCancel: () => void;
};

/** Sticky action bar for selection mode. */
export default function ClipboardBulkBar(props: Props): React.JSX.Element {
	const { count, visible, folders } = props;
	const dialog = useDialog();
	const none = count === 0;
	const allSelected = visible > 0 && count === visible;
	const label = count === 1 ? '1 entry' : `${count} entries`;

	const remove = async () => {
		const ok = await dialog.confirm({
			title: `Delete ${label}?`,
			message: 'This permanently deletes the selected entries, including pinned and filed ones. This cannot be undone.',
			confirmLabel: 'Delete',
			danger: true,
		});
		if (ok) props.onDelete();
	};

	return (
		<div className='ws-clip-bulk' role='region' aria-label='Selection actions'>
			<label className='ws-clip-bulk-all'>
				<input
					type='checkbox'
					checked={allSelected}
					ref={(node) => {
						if (node) node.indeterminate = count > 0 && !allSelected;
					}}
					disabled={visible === 0}
					onChange={() => (allSelected ? props.onClearSelection() : props.onSelectAll())}
				/>
				<span className='ws-sr-only'>Select all visible entries</span>
			</label>
			<span className='ws-clip-bulk-count' aria-live='polite'>
				{count} selected
			</span>
			<div className='ws-clip-bulk-actions'>
				<ClipboardMenu
					label='Move selected entries to'
					triggerLabel='Move selected entries to…'
					triggerClassName='button sm'
					trigger={
						<>
							<FolderInput aria-hidden='true' />
							<span className='ws-hide-sm'>Move to…</span>
						</>
					}
					entries={moveEntries({ folders, currentFolderId: undefined, onMove: props.onMove, onNewFolder: props.onMoveToNewFolder })}
					up
					disabled={none}
				/>
				<button type='button' className='button sm' disabled={none} onClick={() => props.onPin(true)} aria-label='Pin selected entries'>
					<Pin aria-hidden='true' />
					<span className='ws-hide-sm'>Pin</span>
				</button>
				<button type='button' className='button sm' disabled={none} onClick={() => props.onPin(false)} aria-label='Unpin selected entries'>
					<PinOff aria-hidden='true' />
					<span className='ws-hide-sm'>Unpin</span>
				</button>
				<button
					type='button'
					className='button sm danger'
					disabled={none}
					onClick={() => void remove()}
					aria-label='Delete selected entries'>
					<Trash2 aria-hidden='true' />
					<span className='ws-hide-sm'>Delete</span>
				</button>
				<button type='button' className='button ghost sm' onClick={props.onCancel} aria-label='Cancel selection'>
					<X aria-hidden='true' />
					<span className='ws-hide-sm'>Cancel</span>
				</button>
			</div>
		</div>
	);
}
