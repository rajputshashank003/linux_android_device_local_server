import { useCallback, useEffect, useMemo, useState } from 'react';
import { databaseApi } from '../../utils/api_request/database';
export default function useDatabase() {
	const [overview, setOverview] = useState<Record<string, unknown> | null>(null),
		[table, setTable] = useState<Record<string, unknown> | null>(null),
		[selected, setSelected] = useState(''),
		[search, setSearch] = useState(''),
		[debounced, setDebounced] = useState(''),
		[page, setPage] = useState(1),
		[loading, setLoading] = useState(false),
		[error, setError] = useState('');
	useEffect(() => {
		const timer = window.setTimeout(() => setDebounced(search), 250);
		return () => window.clearTimeout(timer);
	}, [search]);
	const refresh = useCallback(async () => {
		setLoading(true);
		setError('');
		try {
			const data = await databaseApi.overview();
			setOverview(data);
			const tables = Array.isArray(data.tables) ? (data.tables as Array<Record<string, unknown>>) : [];
			const name = selected || String(tables[0]?.name || '');
			if (name) {
				setSelected(name);
				setTable(await databaseApi.table(name, page, debounced));
			} else setTable(null);
		} catch (e) {
			setError(e instanceof Error ? e.message : 'Database inspection unavailable.');
		} finally {
			setLoading(false);
		}
	}, [selected, page, debounced]);
	useEffect(() => {
		void refresh();
	}, [refresh]);
	return useMemo(
		() => ({
			overview,
			table,
			selected,
			setSelected: (name: string) => {
				setSelected(name);
				setPage(1);
			},
			search,
			setSearch,
			page,
			setPage,
			loading,
			error,
			refresh,
		}),
		[overview, table, selected, search, page, loading, error, refresh],
	);
}
