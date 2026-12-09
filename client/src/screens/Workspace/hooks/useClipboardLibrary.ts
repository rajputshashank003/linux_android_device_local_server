import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import {
	CLIPBOARD_MAX_BULK,
	clipboardApi,
	type ClipboardBulkAction,
	type ClipboardCounts,
	type ClipboardCurrent,
	type ClipboardFolder,
	type ClipboardItem,
	type ClipboardSort,
	type ClipboardView,
} from '../../../utils/api_request/clipboard';
import usePolling from '../../System/usePolling';
import useSelection from './useSelection';
import { copyToDevice, errorMessage, errorStatus, fitsView } from '../helpers/clipboard';

const POLL_MS = 2500;
export const LIBRARY_PAGE = 100;
export const SEARCH_DELAY_MS = 250;
const NO_COUNTS: ClipboardCounts = { all: 0, pinned: 0, unfiled: 0 };

type Options = {
	/** Receives the full text of an entry the user restores into the editor. */
	onRestore?: (text: string) => void;
};

async function bulkInChunks(ids: number[], action: ClipboardBulkAction, folderId?: number | null): Promise<void> {
	for (let start = 0; start < ids.length; start += CLIPBOARD_MAX_BULK) {
		await clipboardApi.bulk(ids.slice(start, start + CLIPBOARD_MAX_BULK), action, folderId);
	}
}

/**
 * Clipboard library: views (all, pinned, unfiled, folder), server-side search and sort, selection and
 * organization actions. Pin, title and move update the list optimistically and roll back on failure;
 * every change is followed by a refetch, and polling keeps other devices' changes in sync.
 */
export default function useClipboardLibrary({ onRestore }: Options = {}) {
	const [view, setViewState] = useState<ClipboardView>('all');
	const [folderId, setFolderId] = useState<number | null>(null);
	const [search, setSearchState] = useState('');
	const [query, setQuery] = useState('');
	const [sort, setSortState] = useState<ClipboardSort>('newest');
	const [limit, setLimit] = useState(LIBRARY_PAGE);
	const [items, setItems] = useState<ClipboardItem[]>([]);
	const [folders, setFolders] = useState<ClipboardFolder[]>([]);
	const [counts, setCounts] = useState<ClipboardCounts>(NO_COUNTS);
	const [current, setCurrent] = useState<ClipboardCurrent | null>(null);
	const [more, setMore] = useState(false);
	const [loading, setLoading] = useState(true);
	const [loaded, setLoaded] = useState(false);
	const [error, setError] = useState('');
	const [busy, setBusy] = useState<ReadonlySet<number>>(new Set());
	const generation = useRef(0);
	const inFlight = useRef(false);
	const itemsRef = useRef(items);
	itemsRef.current = items;
	const visibleIds = useCallback(() => itemsRef.current.map((item) => item.id), []);
	const selection = useSelection(visibleIds);
	const { prune, clearSelection } = selection;
	const restoreRef = useRef(onRestore);
	restoreRef.current = onRestore;

	// Typing is debounced; clearing the search applies at once (see clearSearch).
	useEffect(() => {
		const next = search.trim();
		if (next === query) return undefined;
		const timer = window.setTimeout(() => {
			setQuery(next);
			setLimit(LIBRARY_PAGE);
		}, SEARCH_DELAY_MS);
		return () => window.clearTimeout(timer);
	}, [search, query]);

	const params = useMemo(() => ({ q: query, view, folder: folderId, sort, limit }), [query, view, folderId, sort, limit]);

	const load = useCallback(
		async (force = false) => {
			if (!force && inFlight.current) return;
			const generationAtStart = ++generation.current;
			inFlight.current = true;
			try {
				const list = await clipboardApi.history(params);
				if (generationAtStart !== generation.current) return;
				setItems(list.items);
				setFolders(list.folders ?? []);
				setCounts(list.counts ?? NO_COUNTS);
				setCurrent(list.current ?? null);
				setMore(Boolean(list.more));
				prune(list.items.map((item) => item.id));
				setError('');
				setLoaded(true);
			} catch (cause) {
				if (generationAtStart !== generation.current) return;
				if (errorStatus(cause) === 404 && params.view === 'folder') {
					// The folder was deleted (possibly on another device): fall back to everything.
					setViewState('all');
					setFolderId(null);
					toast.error('That folder no longer exists. Showing all history.');
					return;
				}
				setError(errorMessage(cause));
			} finally {
				if (generationAtStart === generation.current) {
					inFlight.current = false;
					setLoading(false);
				}
			}
		},
		[params, prune],
	);

	useEffect(() => {
		setLoading(true);
		void load(true);
	}, [load]);
	const poll = useCallback(() => void load(), [load]);
	usePolling(poll, POLL_MS, true);
	const refresh = useCallback(() => load(true), [load]);

	const setView = useCallback((next: ClipboardView, nextFolder: number | null = null) => {
		setViewState(next);
		setFolderId(next === 'folder' ? nextFolder : null);
		setLimit(LIBRARY_PAGE);
	}, []);
	const setSearch = useCallback((value: string) => setSearchState(value), []);
	const clearSearch = useCallback(() => {
		setSearchState('');
		setQuery('');
		setLimit(LIBRARY_PAGE);
	}, []);
	const setSort = useCallback((value: ClipboardSort) => {
		setSortState(value);
		setLimit(LIBRARY_PAGE);
	}, []);
	const loadMore = useCallback(() => setLimit((value) => value + LIBRARY_PAGE), []);

	const markBusy = useCallback((ids: number[], on: boolean) => {
		setBusy((value) => {
			const next = new Set(value);
			ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
			return next;
		});
	}, []);

	/** Applies `patch` locally, runs `request`, and restores the previous list if it fails. Always refetches. */
	const optimistic = useCallback(
		async (ids: number[], patch: (item: ClipboardItem) => ClipboardItem, request: () => Promise<unknown>, success?: string) => {
			const snapshot = itemsRef.current;
			const targets = new Set(ids);
			// A poll already in flight would bring back the old state; discard it.
			generation.current += 1;
			inFlight.current = false;
			setItems((list) =>
				list
					.map((item) => (targets.has(item.id) ? patch(item) : item))
					.filter((item) => !targets.has(item.id) || fitsView(item, view, folderId)),
			);
			markBusy(ids, true);
			let ok = true;
			try {
				await request();
				if (success) toast.success(success);
			} catch (cause) {
				ok = false;
				setItems(snapshot);
				toast.error(errorMessage(cause));
			} finally {
				markBusy(ids, false);
			}
			await load(true);
			return ok;
		},
		[view, folderId, markBusy, load],
	);

	/** Runs a non-optimistic request for some entries with a busy state, then refetches. */
	const guarded = useCallback(
		async (ids: number[], request: () => Promise<void>) => {
			markBusy(ids, true);
			let ok = true;
			try {
				await request();
			} catch (cause) {
				ok = false;
				toast.error(errorMessage(cause));
			} finally {
				markBusy(ids, false);
			}
			await load(true);
			return ok;
		},
		[markBusy, load],
	);

	const togglePin = useCallback(
		(item: ClipboardItem) => {
			const pinned = !item.pinned;
			return optimistic(
				[item.id],
				(entry) => ({ ...entry, pinned, pinnedAt: pinned ? new Date().toISOString() : null }),
				() => clipboardApi.update(item.id, { pinned }),
			);
		},
		[optimistic],
	);

	const rename = useCallback(
		async (item: ClipboardItem, title: string) => {
			const next = title.trim();
			if (next === item.title) return true;
			return optimistic(
				[item.id],
				(entry) => ({ ...entry, title: next }),
				() => clipboardApi.update(item.id, { title: next }),
			);
		},
		[optimistic],
	);

	const move = useCallback(
		(ids: number[], target: number | null) => {
			if (!ids.length) return Promise.resolve(false);
			const name = target === null ? null : (folders.find((folder) => folder.id === target)?.name ?? null);
			const success = target === null ? 'Removed from folder' : `Moved to ${name ?? 'folder'}`;
			return optimistic(
				ids,
				(entry) => ({ ...entry, folderId: target, folderName: name }),
				() => (ids.length === 1 ? clipboardApi.update(ids[0], { folderId: target }) : bulkInChunks(ids, 'move', target)),
				success,
			);
		},
		[folders, optimistic],
	);

	const pinMany = useCallback(
		(ids: number[], pinned: boolean) =>
			optimistic(
				ids,
				(entry) => ({ ...entry, pinned, pinnedAt: pinned ? (entry.pinnedAt ?? new Date().toISOString()) : null }),
				() => bulkInChunks(ids, pinned ? 'pin' : 'unpin'),
				pinned ? 'Pinned' : 'Unpinned',
			),
		[optimistic],
	);

	const remove = useCallback(
		(item: ClipboardItem) =>
			guarded([item.id], async () => {
				await clipboardApi.remove(item.id);
				toast.success('Deleted from history');
			}),
		[guarded],
	);

	const removeMany = useCallback(
		(ids: number[]) =>
			guarded(ids, async () => {
				await bulkInChunks(ids, 'delete');
				clearSelection();
				toast.success(ids.length === 1 ? 'Deleted 1 entry' : `Deleted ${ids.length} entries`);
			}),
		[guarded, clearSelection],
	);

	const clearUnsorted = useCallback(
		() =>
			guarded([], async () => {
				const result = await clipboardApi.clear();
				toast.success(result.deleted === 1 ? 'Cleared 1 unsorted entry' : `Cleared ${result.deleted ?? 0} unsorted entries`);
			}),
		[guarded],
	);

	const withText = useCallback(
		(item: ClipboardItem, action: (text: string) => Promise<void> | void) =>
			guarded([item.id], async () => {
				const entry = await clipboardApi.entry(item.id);
				await action(entry.text);
			}),
		[guarded],
	);
	const copy = useCallback(
		(item: ClipboardItem) =>
			withText(item, async (text) => {
				await copyToDevice(text, null);
				toast.success('Copied to this device');
			}),
		[withText],
	);
	const restore = useCallback(
		(item: ClipboardItem) =>
			withText(item, (text) => {
				restoreRef.current?.(text);
				toast.success('Restored to the editor. Save to share it.');
			}),
		[withText],
	);

	const createFolder = useCallback(
		async (name: string): Promise<ClipboardFolder | null> => {
			try {
				const folder = await clipboardApi.createFolder(name.trim());
				toast.success(`Folder “${folder.name}” created`);
				await load(true);
				return folder;
			} catch (cause) {
				toast.error(errorMessage(cause));
				return null;
			}
		},
		[load],
	);

	const renameFolder = useCallback(
		(folder: ClipboardFolder, name: string) =>
			guarded([], async () => {
				await clipboardApi.renameFolder(folder.id, name.trim());
				toast.success('Folder renamed');
			}),
		[guarded],
	);

	const deleteFolder = useCallback(
		(folder: ClipboardFolder) =>
			guarded([], async () => {
				const result = await clipboardApi.deleteFolder(folder.id);
				if (view === 'folder' && folderId === folder.id) setView('all');
				const released = result.released ?? 0;
				toast.success(
					released ? `Folder deleted. ${released} ${released === 1 ? 'entry' : 'entries'} moved to Unfiled.` : 'Folder deleted',
				);
			}),
		[guarded, view, folderId, setView],
	);

	return {
		...{ view, folderId, setView, search, query, setSearch, clearSearch, sort, setSort, loadMore, refresh },
		...{ items, folders, counts, current, more, loading, loaded, error, busy },
		...{ togglePin, rename, move, pinMany, remove, removeMany, clearUnsorted, copy, restore },
		...{ createFolder, renameFolder, deleteFolder },
		...selection,
	};
}

export type ClipboardLibraryState = ReturnType<typeof useClipboardLibrary>;
