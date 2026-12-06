import { createContext, useContext } from 'react';
export type DatabaseValue = {
	overview: Record<string, unknown> | null;
	table: Record<string, unknown> | null;
	selected: string;
	setSelected: (value: string) => void;
	search: string;
	setSearch: (value: string) => void;
	page: number;
	setPage: (value: number) => void;
	loading: boolean;
	error: string;
	refresh: () => Promise<void>;
};
export const DatabaseContext = createContext<DatabaseValue | null>(null);
export function useDatabaseContext(): DatabaseValue {
	const value = useContext(DatabaseContext);
	if (!value) throw new Error('Database screen requires DatabaseContext.');
	return value;
}
