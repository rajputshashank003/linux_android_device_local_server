import { forwardRef } from 'react';
import { FolderPlus, LayoutGrid, List, Upload } from 'lucide-react';
import SearchField from '../../../../components/SearchField/SearchField';
import { SORT_OPTIONS, type SortKey } from '../../helpers/files';
import type { ViewMode } from '../../hooks/useFiles';

type FileToolbarProps = {
	search: string;
	onSearch: (value: string) => void;
	sort: SortKey;
	onSort: (value: SortKey) => void;
	view: ViewMode;
	onView: (value: ViewMode) => void;
	canManage: boolean;
	uploading: boolean;
	onNewFolder: () => void;
	onUpload: () => void;
};

const FileToolbar = forwardRef<HTMLInputElement, FileToolbarProps>(function FileToolbar(props, searchRef) {
	const { search, onSearch, sort, onSort, view, onView, canManage, uploading, onNewFolder, onUpload } = props;
	const changeSort = (event: React.ChangeEvent<HTMLSelectElement>) => onSort(event.target.value as SortKey);
	const showList = () => onView('list');
	const showGrid = () => onView('grid');
	return (
		<div className='ws-toolbar'>
			<SearchField
				ref={searchRef}
				className='ws-search'
				value={search}
				onChange={onSearch}
				label='Search files'
				placeholder='Search all files'
				hint={<kbd className='kbd'>/</kbd>}
			/>
			<div className='ws-toolbar-group'>
				<label className='ws-sort'>
					<span className='ws-sr-only'>Sort by</span>
					<select value={sort} onChange={changeSort}>
						{SORT_OPTIONS.map((option) => (
							<option key={option.value} value={option.value}>
								{option.label}
							</option>
						))}
					</select>
				</label>
				<div className='ws-segmented' role='group' aria-label='View'>
					<button type='button' aria-pressed={view === 'list'} aria-label='List view' data-tooltip='List view' onClick={showList}>
						<List aria-hidden='true' />
					</button>
					<button type='button' aria-pressed={view === 'grid'} aria-label='Grid view' data-tooltip='Grid view' onClick={showGrid}>
						<LayoutGrid aria-hidden='true' />
					</button>
				</div>
				{canManage && (
					<>
						<button type='button' className='button' onClick={onNewFolder} aria-label='New folder' data-tooltip='New folder'>
							<FolderPlus aria-hidden='true' />
							<span className='ws-hide-sm'>New folder</span>
						</button>
						<button type='button' className='button primary' onClick={onUpload} disabled={uploading} aria-label='Upload files'>
							<Upload aria-hidden='true' />
							<span className='ws-hide-sm'>Upload</span>
						</button>
					</>
				)}
			</div>
		</div>
	);
});

export default FileToolbar;
