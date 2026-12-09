import { useMemo } from 'react';
import { Eraser, Folder, History, Inbox, Pin, SearchX } from 'lucide-react';
import { useDialog } from '../../../../components/Dialog/DialogContext';
import type { ClipboardItem } from '../../../../utils/api_request/clipboard';
import type { ClipboardLibraryState } from '../../hooks/useClipboardLibrary';
import ClipboardBulkBar from './ClipboardBulkBar';
import ClipboardEntryCard from './ClipboardEntryCard';
import ClipboardFolders from './ClipboardFolders';
import ClipboardToolbar from './ClipboardToolbar';
import { useFolderNamePrompt } from './moveMenu';

type Props = {
	library: ClipboardLibraryState;
};

function emptyCopy(library: ClipboardLibraryState, folderName: string) {
	if (library.query) return { icon: SearchX, title: `No results for “${library.query}”`, text: 'Try another word, or search all history.' };
	if (library.view === 'pinned')
		return { icon: Pin, title: 'No pinned entries', text: 'Pin an entry to keep it at the top and safe from “Clear unsorted”.' };
	if (library.view === 'unfiled') return { icon: Inbox, title: 'Nothing unfiled', text: 'Every entry is in a folder.' };
	if (library.view === 'folder')
		return { icon: Folder, title: `“${folderName}” is empty`, text: 'Use Move to… on an entry to file it here.' };
	return { icon: History, title: 'Nothing saved yet', text: 'Saved text appears here.' };
}

/** Saved clipboard entries with views, folders, search, sort and bulk actions. */
export default function ClipboardLibrary({ library }: Props): React.JSX.Element {
	const dialog = useDialog();
	const askName = useFolderNamePrompt(library.folders);
	const folderName = library.folders.find((folder) => folder.id === library.folderId)?.name ?? 'Folder';
	const selectedIds = useMemo(() => [...library.selected], [library.selected]);
	const showFolder = library.view === 'all' || library.view === 'pinned';

	const clearUnsorted = async () => {
		const ok = await dialog.confirm({
			title: 'Clear unsorted entries?',
			message:
				'This permanently deletes entries that are not pinned, not in a folder and have no custom title. Pinned, filed and titled entries are kept.',
			confirmLabel: 'Clear unsorted',
			danger: true,
		});
		if (ok) await library.clearUnsorted();
	};
	const remove = async (item: ClipboardItem) => {
		// Entries someone organized are worth a second look before they are gone for good.
		if (item.pinned || item.folderId !== null || item.title) {
			const ok = await dialog.confirm({
				title: 'Delete this entry?',
				message: 'It is pinned, filed or titled. Deleting it cannot be undone.',
				confirmLabel: 'Delete',
				danger: true,
			});
			if (!ok) return;
		}
		await library.remove(item);
	};
	const moveToNewFolder = async (ids: number[]) => {
		const name = await askName();
		if (!name) return;
		const folder = await library.createFolder(name);
		if (folder) await library.move(ids, folder.id);
	};

	const empty = emptyCopy(library, folderName);
	const EmptyIcon = empty.icon;
	const total = library.items.length;
	const status = library.query
		? `${total}${library.more ? '+' : ''} ${total === 1 ? 'result' : 'results'} for “${library.query}”`
		: `${total}${library.more ? '+' : ''} ${total === 1 ? 'entry' : 'entries'}`;

	return (
		<section className='ws-cliphist ws-clip-library card' aria-labelledby='ws-cliphist-title'>
			<div className='card-header'>
				<div>
					<h2 id='ws-cliphist-title'>Library</h2>
					<p className='muted ws-small'>Every save is kept here. Pin, title or file entries to keep them organized.</p>
				</div>
				{library.counts.all > 0 && (
					<button className='button ghost sm' type='button' onClick={() => void clearUnsorted()}>
						<Eraser aria-hidden='true' /> Clear unsorted
					</button>
				)}
			</div>
			<div className='ws-clip-body'>
				<ClipboardFolders
					view={library.view}
					folderId={library.folderId}
					counts={library.counts}
					folders={library.folders}
					onSelect={library.setView}
					onCreate={library.createFolder}
					onRename={library.renameFolder}
					onDelete={library.deleteFolder}
				/>
				<div className='ws-clip-content'>
					<ClipboardToolbar
						search={library.search}
						sort={library.sort}
						selecting={library.selecting}
						onSearch={library.setSearch}
						onClearSearch={library.clearSearch}
						onSort={library.setSort}
						onSelecting={library.setSelecting}
					/>
					{library.error && (
						<div className='notice error' role='alert'>
							<span>{library.error}</span>
							<button className='button sm' type='button' onClick={() => void library.refresh()}>
								Retry
							</button>
						</div>
					)}
					<p className='ws-sr-only' aria-live='polite'>
						{library.loaded ? status : ''}
					</p>
					{!library.loaded && !library.error ? (
						<ul className='ws-clip-list' aria-hidden='true'>
							{[0, 1, 2].map((key) => (
								<li key={key} className='ws-clip-skeleton'>
									<div className='skeleton' />
									<div className='skeleton' />
									<div className='skeleton' />
								</li>
							))}
						</ul>
					) : library.loaded && total === 0 ? (
						<div className='empty-state ws-cliphist-empty'>
							<EmptyIcon aria-hidden='true' />
							<strong>{empty.title}</strong>
							<p>{empty.text}</p>
							{library.query && (
								<button className='button sm' type='button' onClick={library.clearSearch}>
									Clear search
								</button>
							)}
						</div>
					) : (
						<ul className='ws-clip-list' aria-label='Clipboard entries' aria-busy={library.loading}>
							{library.items.map((item) => (
								<ClipboardEntryCard
									key={item.id}
									item={item}
									query={library.query}
									folders={library.folders}
									current={library.current?.id === item.id}
									showFolder={showFolder}
									busy={library.busy.has(item.id)}
									selecting={library.selecting}
									selected={library.selected.has(item.id)}
									onCopy={(entry) => void library.copy(entry)}
									onTogglePin={(entry) => void library.togglePin(entry)}
									onRename={(entry, title) => void library.rename(entry, title)}
									onMove={(entry, folderId) => void library.move([entry.id], folderId)}
									onMoveToNewFolder={(entry) => void moveToNewFolder([entry.id])}
									onRestore={(entry) => void library.restore(entry)}
									onDelete={(entry) => void remove(entry)}
									onToggleSelect={library.toggleSelected}
								/>
							))}
						</ul>
					)}
					{library.more && (
						<button className='button sm ws-clip-more' type='button' onClick={library.loadMore}>
							Show more
						</button>
					)}
					{library.selecting && (
						<ClipboardBulkBar
							count={selectedIds.length}
							visible={total}
							folders={library.folders}
							onSelectAll={library.selectAll}
							onClearSelection={library.clearSelection}
							onMove={(folderId) => void library.move(selectedIds, folderId)}
							onMoveToNewFolder={() => void moveToNewFolder(selectedIds)}
							onPin={(pinned) => void library.pinMany(selectedIds, pinned)}
							onDelete={() => void library.removeMany(selectedIds)}
							onCancel={() => library.setSelecting(false)}
						/>
					)}
				</div>
			</div>
		</section>
	);
}
