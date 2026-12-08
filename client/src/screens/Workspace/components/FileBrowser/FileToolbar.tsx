import { forwardRef } from 'react';
import { FolderPlus, LayoutGrid, List, Search, Upload, X } from 'lucide-react';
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
	const changeSearch = (event: React.ChangeEvent<HTMLInputElement>) => onSearch(event.target.value);
	const clearSearch = () => onSearch('');
	const searchKey = (event: React.KeyboardEvent<HTMLInputElement>) => {
		if (event.key === 'Escape' && search) {
			event.preventDefault();
			onSearch('');
		}
	};
	const changeSort = (event: React.ChangeEvent<HTMLSelectElement>) => onSort(event.target.value as SortKey);
	const showList = () => onView('list');
	const showGrid = () => onView('grid');
	return (
		<div className='ws-toolbar'>
			<label className='ws-search'>
				<Search className='ws-search-icon' aria-hidden='true' />
				<span className='ws-sr-only'>Search files</span>
				<input
					ref={searchRef}
					type='search'
					value={search}
					onChange={changeSearch}
					onKeyDown={searchKey}
					placeholder='Search all files'
					autoComplete='off'
				/>
				{search ? (
					<button type='button' className='icon-button ghost sm ws-search-clear' aria-label='Clear search' onClick={clearSearch}>
						<X />
					</button>
				) : (
					<span className='ws-search-hint' aria-hidden='true'>
						<kbd className='kbd'>/</kbd>
					</span>
				)}
			</label>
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
					<button type='button' aria-pressed={view === 'list'} aria-label='List view' title='List view' onClick={showList}>
						<List aria-hidden='true' />
					</button>
					<button type='button' aria-pressed={view === 'grid'} aria-label='Grid view' title='Grid view' onClick={showGrid}>
						<LayoutGrid aria-hidden='true' />
					</button>
				</div>
				{canManage && (
					<>
						<button type='button' className='button' onClick={onNewFolder} aria-label='New folder' title='New folder'>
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
