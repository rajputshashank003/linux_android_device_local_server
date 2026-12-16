import { Archive, Download, Eye, FolderInput, FolderOpen, Pencil, Trash2, type LucideIcon } from 'lucide-react';
import type { FileEntry } from '../../../../utils/api_request/files';
import { filesApi } from '../../../../utils/api_request/files';
import { previewMode } from '../../helpers/files';

/** An action either runs a handler or, for downloads, is a plain same-origin link. */
export type FileAction = { key: string; label: string; icon: LucideIcon; run?: () => void; href?: string; danger?: boolean };

export type FileHandlers = {
	open: (item: FileEntry) => void;
	preview: (item: FileEntry) => void;
	rename: (item: FileEntry) => void;
	move: (item: FileEntry) => void;
	remove: (item: FileEntry) => void;
};

export type FileFeatures = { management: boolean; preview: boolean; zip: boolean };

/** The actions offered for one entry, gated by server capabilities (legacy ui.html render()). */
export function actionsFor(item: FileEntry, handlers: FileHandlers, features: FileFeatures): FileAction[] {
	const list: FileAction[] = [];
	if (item.folder) {
		list.push({ key: 'open', label: 'Open', icon: FolderOpen, run: () => handlers.open(item) });
		if (features.zip) list.push({ key: 'zip', label: 'Download ZIP', icon: Archive, href: filesApi.zipUrl(item.path) });
	} else {
		if (features.preview && previewMode(item))
			list.push({ key: 'preview', label: 'Preview', icon: Eye, run: () => handlers.preview(item) });
		list.push({ key: 'download', label: 'Download', icon: Download, href: filesApi.downloadUrl(item.path) });
	}
	if (features.management) {
		list.push(
			{ key: 'rename', label: 'Rename', icon: Pencil, run: () => handlers.rename(item) },
			{ key: 'move', label: 'Move', icon: FolderInput, run: () => handlers.move(item) },
			{ key: 'delete', label: 'Delete', icon: Trash2, run: () => handlers.remove(item), danger: true },
		);
	}
	return list;
}

function stop(event: React.MouseEvent): void {
	event.stopPropagation();
}

type InlineActionsProps = {
	item: FileEntry;
	actions: FileAction[];
};

/** Hover-revealed icon buttons on pointer devices (hidden on touch, where the `⋯` menu is used). */
export default function InlineActions({ item, actions }: InlineActionsProps): React.JSX.Element {
	return (
		<div className='ws-inline-actions'>
			{actions
				.filter((action) => action.key !== 'open')
				.map((action) => {
					const Icon = action.icon;
					const className = action.danger ? 'icon-button ghost sm ws-action is-danger' : 'icon-button ghost sm ws-action';
					const run = (event: React.MouseEvent) => {
						event.stopPropagation();
						action.run?.();
					};
					return action.href ? (
						<a
							key={action.key}
							className={className}
							href={action.href}
							aria-label={`${action.label} ${item.name}`}
							data-tooltip={action.label}
							onClick={stop}>
							<Icon aria-hidden='true' />
						</a>
					) : (
						<button
							key={action.key}
							type='button'
							className={className}
							aria-label={`${action.label} ${item.name}`}
							data-tooltip={action.label}
							onClick={run}>
							<Icon aria-hidden='true' />
						</button>
					);
				})}
		</div>
	);
}
