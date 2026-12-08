import { useState } from 'react';
import { formatBytes, formatDateTime, formatRelative } from '../../../../utils/format';
import { filesApi, type FileEntry } from '../../../../utils/api_request/files';
import { isThumbnailable } from '../../helpers/files';
import FileIcon from './FileIcon';
import { actionsFor, type FileFeatures, type FileHandlers } from './FileActions';
import RowMenu from './RowMenu';

function Thumbnail({ item }: { item: FileEntry }): React.JSX.Element {
	const [failed, setFailed] = useState(false);
	const fail = () => setFailed(true);
	return failed ? (
		<FileIcon name={item.name} size='lg' />
	) : (
		<img className='ws-thumb' src={filesApi.previewUrl(item.path)} alt='' loading='lazy' decoding='async' onError={fail} />
	);
}

type FileGridProps = {
	items: FileEntry[];
	handlers: FileHandlers;
	features: FileFeatures;
};

export default function FileGrid({ items, handlers, features }: FileGridProps): React.JSX.Element {
	return (
		<ul className='ws-grid' aria-label='Files'>
			{items.map((item) => {
				const actions = actionsFor(item, handlers, features);
				const activate = () => (item.folder ? handlers.open(item) : handlers.preview(item));
				const canActivate = item.folder || features.preview;
				return (
					<li className='ws-card' key={item.path}>
						<button
							type='button'
							className='ws-card-hit'
							onClick={activate}
							disabled={!canActivate}
							aria-label={item.folder ? `Open folder ${item.name}` : `Preview ${item.name}`}>
							<span className='ws-card-media'>
								{features.preview && isThumbnailable(item) ? (
									<Thumbnail item={item} />
								) : (
									<FileIcon name={item.name} folder={item.folder} size='lg' />
								)}
							</span>
							<span className='ws-card-name' title={item.name}>
								{item.name}
							</span>
							<span className='ws-card-meta' title={formatDateTime(item.modified)}>
								{item.folder ? 'Folder' : formatBytes(item.size)} · {formatRelative(item.modified)}
							</span>
						</button>
						<div className='ws-card-menu'>
							<RowMenu label={item.name} actions={actions} />
						</div>
					</li>
				);
			})}
		</ul>
	);
}
