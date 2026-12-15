import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Search, UploadCloud } from 'lucide-react';
import { useDialog } from '../../../../components/Dialog/DialogContext';
import { ownsShortcut, useIsEmbedded } from '../../../../components/ToolPanel/embedded';
import { useActive } from '../../../../context/ActiveContext';
import { useFeatures } from '../../../../context/CapabilitiesContext';
import type { FileEntry } from '../../../../utils/api_request/files';
import { previewMode, validateName } from '../../helpers/files';
import useFiles from '../../hooks/useFiles';
import useUpload from '../../hooks/useUpload';
import Breadcrumbs from '../FileBrowser/Breadcrumbs';
import type { FileHandlers } from '../FileBrowser/FileActions';
import FileGrid from '../FileBrowser/FileGrid';
import FileList from '../FileBrowser/FileList';
import FileToolbar from '../FileBrowser/FileToolbar';
import MoveDialog from '../FileBrowser/MoveDialog';
import UploadPanel from '../FileBrowser/UploadPanel';
import PreviewModal from '../Preview/PreviewModal';
import useFileDrop from './useFileDrop';

const FEATURE_KEYS = ['management', 'preview', 'zip'] as const;

/** File browser: navigation, search, sort, list/grid, upload (picker + drag & drop), preview and management. */
export default function FilesSection(): React.JSX.Element {
	const files = useFiles();
	const features = useFeatures(FEATURE_KEYS);
	const dialog = useDialog();
	const embedded = useIsEmbedded();
	const active = useActive();
	const upload = useUpload(files.refresh);
	const [previewing, setPreviewing] = useState<FileEntry | null>(null);
	const [moving, setMoving] = useState<FileEntry | null>(null);
	const searchRef = useRef<HTMLInputElement>(null);
	const picker = useRef<HTMLInputElement>(null);
	const startUpload = useCallback((list: File[]) => void upload.start(list, files.path), [upload, files.path]);
	const drop = useFileDrop(features.management && !files.searching, startUpload);

	useEffect(() => {
		const key = (event: KeyboardEvent) => {
			const target = event.target as HTMLElement | null;
			if (target?.closest('input, textarea, select, [contenteditable="true"]') || document.querySelector('[role="dialog"]')) return;
			// Page and side-panel copies of Files both listen: only the one that has focus takes the shortcut, and a
			// Files section kept mounted but hidden takes none.
			if (!active || !ownsShortcut(embedded, target)) return;
			if (event.key === '/' || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k')) {
				event.preventDefault();
				searchRef.current?.focus();
			}
		};
		document.addEventListener('keydown', key);
		return () => document.removeEventListener('keydown', key);
	}, [active, embedded]);

	const previewable = useMemo(() => files.items.filter((item) => previewMode(item)), [files.items]);
	const handlers = useMemo<FileHandlers>(
		() => ({
			open: (item) => files.openFolder(item.path),
			preview: (item) => setPreviewing(item),
			move: (item) => setMoving(item),
			rename: async (item) => {
				const name = await dialog.prompt({
					title: `Rename ${item.folder ? 'folder' : 'file'}`,
					label: 'New name',
					defaultValue: item.name,
					confirmLabel: 'Rename',
					validate: validateName,
				});
				if (name !== null && name.trim() !== item.name) await files.rename(item, name);
			},
			remove: async (item) => {
				const ok = await dialog.confirm({
					title: `Delete ${item.folder ? 'folder' : 'file'}?`,
					message: (
						<>
							<strong>{item.name}</strong> {item.folder ? 'and everything inside it ' : ''}will be permanently deleted. This cannot be
							undone.
						</>
					),
					confirmLabel: 'Delete',
					danger: true,
				});
				if (ok) await files.remove(item);
			},
		}),
		[dialog, files],
	);
	const newFolder = async () => {
		const name = await dialog.prompt({
			title: 'New folder',
			label: 'Folder name',
			placeholder: 'Untitled folder',
			confirmLabel: 'Create',
			validate: validateName,
		});
		if (name !== null) await files.mkdir(name);
	};
	const pick = (event: React.ChangeEvent<HTMLInputElement>) => {
		const list = [...(event.target.files ?? [])];
		event.target.value = '';
		startUpload(list);
	};
	const count = files.items.length;
	return (
		<div className='ws-files' {...drop.props}>
			<FileToolbar
				ref={searchRef}
				search={files.search}
				onSearch={files.setSearch}
				sort={files.sort}
				onSort={files.setSort}
				view={files.view}
				onView={files.setView}
				canManage={features.management}
				uploading={upload.busy}
				onNewFolder={() => void newFolder()}
				onUpload={() => picker.current?.click()}
			/>
			<input ref={picker} type='file' multiple hidden onChange={pick} data-testid='upload-input' />
			<div className='ws-location-bar'>
				{files.searching ? (
					<p className='ws-search-summary'>
						<Search aria-hidden='true' /> Results for “{files.search.trim()}”
					</p>
				) : (
					<Breadcrumbs path={files.path} onOpen={files.openFolder} />
				)}
				<span className='ws-count' aria-live='polite'>
					{files.loading ? '' : `${count} item${count === 1 ? '' : 's'}`}
				</span>
			</div>
			<UploadPanel uploads={upload.uploads} busy={upload.busy} onCancel={upload.cancel} onDismiss={upload.dismiss} />
			{files.error ? (
				<div className='notice error' role='alert'>
					<span>{files.error}</span>
					<button className='button sm' type='button' onClick={() => void files.refresh()}>
						Retry
					</button>
				</div>
			) : files.loading && !count ? (
				<div className='ws-skeleton' aria-busy='true' aria-label='Loading files'>
					{[0, 1, 2, 3, 4].map((row) => (
						<div key={row} className='skeleton ws-skeleton-row' />
					))}
				</div>
			) : !count ? (
				<div className='empty-state ws-empty'>
					{files.searching ? (
						<>
							<strong>No matches</strong>
							<span>Nothing in your files matches “{files.search.trim()}”.</span>
						</>
					) : (
						<>
							<UploadCloud aria-hidden='true' />
							<strong>This folder is empty</strong>
							<span>{features.management ? 'Drop files here or use Upload to add some.' : 'Nothing has been shared here yet.'}</span>
						</>
					)}
				</div>
			) : files.view === 'grid' ? (
				<FileGrid items={files.items} handlers={handlers} features={features} />
			) : (
				<FileList items={files.items} handlers={handlers} features={features} showLocation={files.searching} />
			)}
			{drop.active && (
				<div className='ws-drop' aria-hidden='true'>
					<UploadCloud />
					<strong>Drop to upload</strong>
					<span>to {files.path || 'Shared'}</span>
				</div>
			)}
			{previewing && (
				<PreviewModal item={previewing} siblings={previewable} onNavigate={setPreviewing} onClose={() => setPreviewing(null)} />
			)}
			{moving && <MoveDialog item={moving} onClose={() => setMoving(null)} onMove={files.move} />}
		</div>
	);
}
