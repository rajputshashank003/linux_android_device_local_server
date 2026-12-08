import { formatBytes, formatDateTime, formatRelative } from '../../../../utils/format';
import type { FileEntry } from '../../../../utils/api_request/files';
import FileIcon from './FileIcon';
import InlineActions, { actionsFor, type FileFeatures, type FileHandlers } from './FileActions';
import RowMenu from './RowMenu';

type FileListProps = {
	items: FileEntry[];
	handlers: FileHandlers;
	features: FileFeatures;
	showLocation: boolean;
};

export default function FileList({ items, handlers, features, showLocation }: FileListProps): React.JSX.Element {
	return (
		<div className='ws-list' role='table' aria-label='Files'>
			<div className='ws-list-head' role='row'>
				<span role='columnheader'>Name</span>
				<span role='columnheader'>Size</span>
				<span role='columnheader'>Modified</span>
				<span role='columnheader' className='ws-sr-only'>
					Actions
				</span>
			</div>
			{items.map((item) => {
				const actions = actionsFor(item, handlers, features);
				const activate = () => (item.folder ? handlers.open(item) : handlers.preview(item));
				const location = showLocation && item.path.includes('/') ? item.path.slice(0, item.path.lastIndexOf('/')) : '';
				return (
					<div className='ws-row' role='row' key={item.path}>
						<span className='ws-cell-name' role='cell'>
							<FileIcon name={item.name} folder={item.folder} />
							<span className='ws-name-stack'>
								{item.folder || features.preview ? (
									<button type='button' className='ws-name' onClick={activate} title={item.name}>
										{item.name}
									</button>
								) : (
									<a className='ws-name' href={actions.find((a) => a.key === 'download')?.href} title={item.name}>
										{item.name}
									</a>
								)}
								{location && <small className='ws-location'>in {location}</small>}
								<small className='ws-row-meta'>
									{item.folder ? 'Folder' : formatBytes(item.size)} · {formatRelative(item.modified)}
								</small>
							</span>
						</span>
						<span className='ws-cell-meta' role='cell'>
							{item.folder ? '—' : formatBytes(item.size)}
						</span>
						<span className='ws-cell-meta' role='cell' title={formatDateTime(item.modified)}>
							{formatRelative(item.modified)}
						</span>
						<span className='ws-cell-actions' role='cell'>
							<InlineActions item={item} actions={actions} />
							<RowMenu label={item.name} actions={actions} />
						</span>
					</div>
				);
			})}
		</div>
	);
}
