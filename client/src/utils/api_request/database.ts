import { apiRequest } from './utils';
const q = (value: string) => encodeURIComponent(value);
export const databaseApi = {
	overview: () => apiRequest<Record<string, unknown>>('/api/database/overview'),
	table: (name: string, page = 1, search = '') =>
		apiRequest<Record<string, unknown>>(`/api/database/table?name=${q(name)}&page=${page}&limit=25&search=${q(search)}`),
};
