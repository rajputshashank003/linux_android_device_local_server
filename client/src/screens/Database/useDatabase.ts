import { useCallback, useEffect, useRef, useState } from 'react';
import { databaseApi, type DatabaseOverview, type DatabaseTable, type SortDirection } from '../../utils/api_request/database';

const errorText = (cause: unknown, fallback: string) => (cause instanceof Error && cause.message ? cause.message : fallback);

/** Overview loads once (and on Refresh); the selected table reloads on page, search and sort changes. */
export default function useDatabase() {
	const [overview, setOverview] = useState<DatabaseOverview | null>(null);
	const [overviewError, setOverviewError] = useState('');
	const [table, setTable] = useState<DatabaseTable | null>(null);
	const [tableError, setTableError] = useState('');
	const [selected, setSelectedState] = useState('');
	const [search, setSearchState] = useState('');
	const [debounced, setDebounced] = useState('');
	const [page, setPage] = useState(1);
	const [sort, setSort] = useState<{ sort: string; direction: SortDirection }>({ sort: '', direction: 'asc' });
	const [loadingOverview, setLoadingOverview] = useState(true);
	const [loadingTable, setLoadingTable] = useState(false);
	const [reloadKey, setReloadKey] = useState(0);
	const tableRequest = useRef(0);

	const loadOverview = useCallback(async () => {
		setLoadingOverview(true);
		setOverviewError('');
		try {
			const data = await databaseApi.overview();
			setOverview(data);
			setSelectedState((current) => current || data.tables?.[0]?.name || '');
		} catch (cause) {
			setOverviewError(errorText(cause, 'Database inspection unavailable.'));
		} finally {
			setLoadingOverview(false);
		}
	}, []);

	useEffect(() => {
		void loadOverview();
	}, [loadOverview]);

	useEffect(() => {
		const timer = window.setTimeout(() => setDebounced(search.trim()), 250);
		return () => window.clearTimeout(timer);
	}, [search]);

	useEffect(() => {
		if (!selected) return;
		const id = ++tableRequest.current;
		setLoadingTable(true);
		setTableError('');
		databaseApi
			.table({ name: selected, page, search: debounced, sort: sort.sort, direction: sort.direction })
			.then((data) => {
				if (id === tableRequest.current) setTable(data);
			})
			.catch((cause: unknown) => {
				if (id === tableRequest.current) setTableError(errorText(cause, 'Could not load this table.'));
			})
			.finally(() => {
				if (id === tableRequest.current) setLoadingTable(false);
			});
	}, [selected, page, debounced, sort, reloadKey]);

	const setSelected = useCallback((name: string) => {
		setSelectedState(name);
		setPage(1);
		setSort({ sort: '', direction: 'asc' });
		setSearchState('');
		setDebounced('');
	}, []);
	const setSearch = useCallback((value: string) => {
		setSearchState(value);
		setPage(1);
	}, []);
	const refresh = useCallback(async () => {
		await loadOverview();
		setReloadKey((key) => key + 1);
	}, [loadOverview]);

	return {
		overview,
		overviewError,
		table: table && table.table === selected ? table : null,
		tableError,
		selected,
		setSelected,
		search,
		setSearch,
		page,
		setPage,
		sort,
		setSort: (next: { sort: string; direction: SortDirection }) => {
			setSort(next);
			setPage(1);
		},
		loadingOverview,
		loadingTable,
		refresh,
	};
}

export type DatabaseValue = ReturnType<typeof useDatabase>;
