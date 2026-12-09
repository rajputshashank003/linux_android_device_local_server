import { useCallback } from 'react';
import { FolderMinus, FolderPlus } from 'lucide-react';
import { useDialog } from '../../../../components/Dialog/DialogContext';
import { CLIPBOARD_MAX_FOLDER_NAME, type ClipboardFolder } from '../../../../utils/api_request/clipboard';
import type { MenuEntry } from './ClipboardMenu';

type MoveOptions = {
	folders: ClipboardFolder[];
	/** The folder the entries are in; `undefined` for a mixed selection. */
	currentFolderId: number | null | undefined;
	onMove: (folderId: number | null) => void;
	onNewFolder: () => void;
};

/** "Move to…" choices: every folder, "Remove from folder" and "New folder…". */
export function moveEntries({ folders, currentFolderId, onMove, onNewFolder }: MoveOptions): MenuEntry[] {
	return [
		...folders.map((folder) => ({
			key: `folder-${folder.id}`,
			label: folder.name,
			checked: currentFolderId === folder.id,
			disabled: currentFolderId === folder.id,
			run: () => onMove(folder.id),
		})),
		{ key: 'unfile', label: 'Remove from folder', icon: FolderMinus, disabled: currentFolderId === null, run: () => onMove(null) },
		{ key: 'new', label: 'New folder…', icon: FolderPlus, run: onNewFolder },
	];
}

/** Checks a folder name the way the server does (required, ≤60 characters, unique ignoring case). */
export function folderNameProblem(value: string, folders: ClipboardFolder[], exceptId?: number): string | null {
	const name = value.trim();
	if (!name) return 'Enter a folder name.';
	if (name.length > CLIPBOARD_MAX_FOLDER_NAME) return `Folder names are limited to ${CLIPBOARD_MAX_FOLDER_NAME} characters.`;
	const lower = name.toLocaleLowerCase();
	if (folders.some((folder) => folder.id !== exceptId && folder.name.toLocaleLowerCase() === lower))
		return 'A folder with this name already exists.';
	return null;
}

/** Asks for a folder name in the shared dialog. Resolves to the trimmed name, or null when cancelled. */
export function useFolderNamePrompt(folders: ClipboardFolder[]) {
	const dialog = useDialog();
	return useCallback(
		async (folder?: ClipboardFolder) => {
			const value = await dialog.prompt({
				title: folder ? 'Rename folder' : 'New folder',
				label: 'Folder name',
				defaultValue: folder?.name ?? '',
				placeholder: 'e.g. Snippets',
				confirmLabel: folder ? 'Rename' : 'Create folder',
				validate: (input) => folderNameProblem(input, folders, folder?.id),
			});
			return value === null ? null : value.trim();
		},
		[dialog, folders],
	);
}
