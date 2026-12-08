import { apiRequest } from './utils';

export type DatabaseTableSummary = { name: string; recordCount: number };
export type DatabaseOverview = {
	type?: string;
	state?: string;
	identifier?: string;
	sizeBytes?: number;
	schemaVersion?: number;
	readOnly?: boolean;
	checkedAt?: number;
	tables?: DatabaseTableSummary[];
	error?: string;
};
export type DatabaseColumn = {
	name: string;
	type?: string;
	primaryKey?: boolean;
	notNull?: boolean;
	default?: unknown;
	redacted?: boolean;
};
export type DatabaseRelationship = { from?: string; table?: string; to?: string; [key: string]: unknown };
export type DatabaseTable = {
	table: string;
	columns: DatabaseColumn[];
	relationships?: DatabaseRelationship[];
	records: Array<Record<string, unknown>>;
	total: number;
	page: number;
	limit: number;
	pages: number;
	sort?: string;
	direction?: 'ASC' | 'DESC';
	search?: string;
};
export type SortDirection = 'asc' | 'desc';
export type TableQuery = {
	name: string;
	page?: number;
	limit?: number;
	search?: string;
	sort?: string;
	direction?: SortDirection;
};

export const databaseApi = {
	overview: () => apiRequest<DatabaseOverview>('/api/database/overview'),
	table: ({ name, page = 1, limit = 25, search = '', sort = '', direction = 'asc' }: TableQuery) => {
		const query = new URLSearchParams({ name, page: String(page), limit: String(limit), search, sort, direction });
		return apiRequest<DatabaseTable>(`/api/database/table?${query.toString()}`);
	},
};
