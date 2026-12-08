import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { filesApi, type FileEntry } from '../../../utils/api_request/files';
import { readStorage, writeStorage } from '../../../utils/storage';
import { SORT_OPTIONS, sortItems, type SortKey } from '../helpers/files';

export type ViewMode = 'list' | 'grid';

const SORT_KEY = 'myforever-files-sort';
const VIEW_KEY = 'myforever-files-view';

function message(cause: unknown): string {
	return cause instanceof Error ? cause.message : 'Request failed.';
}

export default function useFiles() {
	const [params, setParams] = useSearchParams();
	const path = params.get('path') || '';
	const [rawItems, setRawItems] = useState<FileEntry[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState('');
	const [search, setSearchState] = useState('');
	const [query, setQuery] = useState('');
	const [sort, setSortState] = useState<SortKey>(() => {
		const saved = readStorage(SORT_KEY) as SortKey;
		return SORT_OPTIONS.some((option) => option.value === saved) ? saved : 'name-asc';
	});
	const [view, setViewState] = useState<ViewMode>(() => (readStorage(VIEW_KEY) === 'grid' ? 'grid' : 'list'));
	const generation = useRef(0);

	useEffect(() => {
		const timer = window.setTimeout(() => setQuery(search.trim()), 220);
		return () => window.clearTimeout(timer);
	}, [search]);

	const refresh = useCallback(async () => {
		const current = ++generation.current;
		setLoading(true);
		setError('');
		try {
			const result = query ? await filesApi.search(query) : await filesApi.list(path);
			if (current !== generation.current) return;
			setRawItems(Array.isArray(result.items) ? result.items : []);
		} catch (cause) {
			if (current === generation.current) {
				setRawItems([]);
				setError(message(cause));
			}
		} finally {
			if (current === generation.current) setLoading(false);
		}
	}, [path, query]);

	useEffect(() => {
		void refresh();
	}, [refresh]);

	/** Pushes a history entry so browser back/forward walk through folders. */
	const openFolder = useCallback(
		(next: string) => {
			setSearchState('');
			setQuery('');
			const nextParams = new URLSearchParams(params);
			if (next) nextParams.set('path', next);
			else nextParams.delete('path');
			setParams(nextParams);
		},
		[params, setParams],
	);

	const setSearch = useCallback((value: string) => setSearchState(value), []);
	const setSort = useCallback((value: SortKey) => {
		setSortState(value);
		writeStorage(SORT_KEY, value);
	}, []);
	const setView = useCallback((value: ViewMode) => {
		setViewState(value);
		writeStorage(VIEW_KEY, value);
	}, []);

	const run = useCallback(
		async (task: () => Promise<unknown>, success: string): Promise<boolean> => {
			try {
				await task();
				toast.success(success);
				await refresh();
				return true;
			} catch (cause) {
				toast.error(message(cause));
				return false;
			}
		},
		[refresh],
	);

	const mkdir = useCallback((name: string) => run(() => filesApi.mkdir(path, name.trim()), `Created “${name.trim()}”`), [path, run]);
	const rename = useCallback(
		(item: FileEntry, name: string) => run(() => filesApi.rename(item.path, name.trim()), `Renamed to “${name.trim()}”`),
		[run],
	);
	const move = useCallback(
		(item: FileEntry, destination: string) =>
			run(() => filesApi.move(item.path, destination), `Moved “${item.name}” to ${destination || 'Shared'}`),
		[run],
	);
	const remove = useCallback((item: FileEntry) => run(() => filesApi.remove(item.path), `Deleted “${item.name}”`), [run]);

	const items = useMemo(() => sortItems(rawItems, sort), [rawItems, sort]);
	const searching = Boolean(query);

	return {
		path,
		items,
		loading,
		error,
		refresh,
		search,
		setSearch,
		searching,
		sort,
		setSort,
		view,
		setView,
		openFolder,
		mkdir,
		rename,
		move,
		remove,
	};
}

export type FilesState = ReturnType<typeof useFiles>;
