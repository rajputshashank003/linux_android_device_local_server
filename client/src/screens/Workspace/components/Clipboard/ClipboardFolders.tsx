import { useRef } from 'react';
import { Ellipsis, Folder, FolderPlus, History, Inbox, Pencil, Pin, Trash2, type LucideIcon } from 'lucide-react';
import { useDialog } from '../../../../components/Dialog/DialogContext';
import type { ClipboardCounts, ClipboardFolder, ClipboardView } from '../../../../utils/api_request/clipboard';
import ClipboardMenu from './ClipboardMenu';
import { useFolderNamePrompt } from './moveMenu';

type Props = {
	view: ClipboardView;
	folderId: number | null;
	counts: ClipboardCounts;
	folders: ClipboardFolder[];
	onSelect: (view: ClipboardView, folderId?: number | null) => void;
	onCreate: (name: string) => Promise<unknown>;
	onRename: (folder: ClipboardFolder, name: string) => Promise<unknown>;
	onDelete: (folder: ClipboardFolder) => Promise<unknown>;
};

const VIEWS: { view: Exclude<ClipboardView, 'folder'>; label: string; icon: LucideIcon; countKey: keyof ClipboardCounts }[] = [
	{ view: 'all', label: 'All history', icon: History, countKey: 'all' },
	{ view: 'pinned', label: 'Pinned', icon: Pin, countKey: 'pinned' },
	{ view: 'unfiled', label: 'Unfiled', icon: Inbox, countKey: 'unfiled' },
];

/** Library navigation: a rail on wide screens, a row of scrollable chips on phones (same markup). */
export default function ClipboardFolders({
	view,
	folderId,
	counts,
	folders,
	onSelect,
	onCreate,
	onRename,
	onDelete,
}: Props): React.JSX.Element {
	const dialog = useDialog();
	const askName = useFolderNamePrompt(folders);
	const allButton = useRef<HTMLButtonElement>(null);

	const create = async () => {
		const name = await askName();
		if (name) await onCreate(name);
	};
	const rename = async (folder: ClipboardFolder) => {
		const name = await askName(folder);
		if (name && name !== folder.name) await onRename(folder, name);
	};
	const remove = async (folder: ClipboardFolder) => {
		const entries =
			folder.count === 1 ? 'The 1 entry in it is' : folder.count ? `The ${folder.count} entries in it are` : 'Its entries are';
		const ok = await dialog.confirm({
			title: `Delete folder “${folder.name}”?`,
			message: `${entries} kept and move to Unfiled. Only the folder is removed.`,
			confirmLabel: 'Delete folder',
			danger: true,
		});
		if (!ok) return;
		await onDelete(folder);
		// The folder's menu trigger is gone; keep focus inside the navigation.
		allButton.current?.focus();
	};

	return (
		<nav className='ws-clip-nav' aria-label='Clipboard library'>
			<ul className='ws-clip-nav-list'>
				{VIEWS.map((entry) => {
					const Icon = entry.icon;
					return (
						<li key={entry.view}>
							<button
								ref={entry.view === 'all' ? allButton : undefined}
								type='button'
								className='ws-clip-nav-item'
								aria-current={view === entry.view ? 'true' : undefined}
								onClick={() => onSelect(entry.view)}>
								<Icon aria-hidden='true' />
								<span className='ws-clip-nav-label'>{entry.label}</span>
								<span className='ws-clip-count'>{counts[entry.countKey]}</span>
							</button>
						</li>
					);
				})}
				<li className='ws-clip-nav-head'>
					<span className='ws-clip-nav-heading'>Folders</span>
					<button
						type='button'
						className='icon-button ghost sm ws-clip-new-folder'
						aria-label='New folder'
						data-tooltip='New folder'
						onClick={() => void create()}>
						<FolderPlus aria-hidden='true' />
						<span className='ws-clip-new-folder-text'>New folder</span>
					</button>
				</li>
				{folders.map((folder) => {
					const active = view === 'folder' && folderId === folder.id;
					return (
						<li key={folder.id} className={active ? 'ws-clip-folder is-active' : 'ws-clip-folder'}>
							<button
								type='button'
								className='ws-clip-nav-item'
								aria-current={active ? 'true' : undefined}
								onClick={() => onSelect('folder', folder.id)}>
								<Folder aria-hidden='true' />
								<span className='ws-clip-nav-label'>{folder.name}</span>
								<span className='ws-clip-count'>{folder.count}</span>
							</button>
							<ClipboardMenu
								label={`Folder ${folder.name}`}
								triggerLabel={`Folder actions for ${folder.name}`}
								triggerClassName='icon-button ghost sm ws-clip-folder-menu'
								trigger={<Ellipsis aria-hidden='true' />}
								entries={[
									{ key: 'rename', label: 'Rename', icon: Pencil, run: () => void rename(folder) },
									{ key: 'delete', label: 'Delete folder', icon: Trash2, danger: true, run: () => void remove(folder) },
								]}
							/>
						</li>
					);
				})}
			</ul>
		</nav>
	);
}
