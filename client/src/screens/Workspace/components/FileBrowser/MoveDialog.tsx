import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronRight, Folder } from 'lucide-react';
import Modal from '../../../../components/Modal/Modal';
import { filesApi, type FileEntry } from '../../../../utils/api_request/files';
import { parentOf } from '../../helpers/files';
import Breadcrumbs from './Breadcrumbs';

type MoveDialogProps = {
	item: FileEntry;
	onClose: () => void;
	onMove: (item: FileEntry, destination: string) => Promise<boolean>;
};

/** Folder picker for `/api/move`: browse folders, then move the item into the open one. */
export default function MoveDialog({ item, onClose, onMove }: MoveDialogProps): React.JSX.Element {
	const source = parentOf(item.path);
	const [browse, setBrowse] = useState(source);
	const [folders, setFolders] = useState<FileEntry[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState('');
	const [moving, setMoving] = useState(false);
	const generation = useRef(0);

	const load = useCallback(async () => {
		const current = ++generation.current;
		setLoading(true);
		setError('');
		try {
			const data = await filesApi.list(browse);
			if (current !== generation.current) return;
			setFolders(data.items.filter((entry) => entry.folder && entry.path !== item.path));
		} catch (cause) {
			if (current === generation.current) setError(cause instanceof Error ? cause.message : 'Folders could not be loaded.');
		} finally {
			if (current === generation.current) setLoading(false);
		}
	}, [browse, item.path]);

	useEffect(() => {
		void load();
	}, [load]);

	const same = browse === source;
	const confirm = async () => {
		setMoving(true);
		const ok = await onMove(item, browse);
		setMoving(false);
		if (ok) onClose();
	};
	const retry = () => void load();
	return (
		<Modal
			title={`Move “${item.name}”`}
			onClose={onClose}
			width={480}
			footer={
				<>
					<button type='button' className='button' onClick={onClose}>
						Cancel
					</button>
					<button type='button' className='button primary' onClick={() => void confirm()} disabled={same || moving || loading}>
						{moving ? 'Moving…' : `Move to ${browse ? browse.split('/').pop() : 'Shared'}`}
					</button>
				</>
			}>
			<div className='ws-move'>
				<Breadcrumbs path={browse} onOpen={setBrowse} label='Destination path' />
				{error ? (
					<div className='notice error' role='alert'>
						{error}
						<button type='button' className='button sm' onClick={retry}>
							Retry
						</button>
					</div>
				) : loading ? (
					<div className='ws-move-list' aria-busy='true'>
						<div className='skeleton ws-skeleton-row' />
						<div className='skeleton ws-skeleton-row' />
					</div>
				) : folders.length ? (
					<ul className='ws-move-list' aria-label='Folders'>
						{folders.map((folder) => {
							const open = () => setBrowse(folder.path);
							return (
								<li key={folder.path}>
									<button type='button' className='ws-move-folder' onClick={open}>
										<Folder aria-hidden='true' />
										<span>{folder.name}</span>
										<ChevronRight aria-hidden='true' />
									</button>
								</li>
							);
						})}
					</ul>
				) : (
					<p className='ws-move-empty muted'>No subfolders here.</p>
				)}
				{same && <small className='muted'>Open a different folder to move it there.</small>}
			</div>
		</Modal>
	);
}
