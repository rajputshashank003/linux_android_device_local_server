import { apiRequest, uploadFile } from './utils';

export type FileEntry = { name: string; path: string; size: number | null; modified: string; folder: boolean };
export type FileList = { path: string; items: FileEntry[] };

const q = (value: string) => encodeURIComponent(value);

export const filesApi = {
	list: (path = '') => apiRequest<FileList>(`/api/list?path=${q(path)}`),
	search: (query: string) => apiRequest<{ items: FileEntry[] }>(`/api/search?q=${q(query)}`),
	mkdir: (path: string, name: string) => apiRequest(`/api/mkdir?path=${q(path)}&name=${q(name)}`, { method: 'PUT' }),
	rename: (path: string, name: string) => apiRequest<{ path: string }>('/api/rename', { method: 'POST', data: { path, name } }),
	move: (path: string, destination: string) => apiRequest('/api/move', { method: 'POST', data: { path, destination } }),
	remove: (path: string) => apiRequest('/api/delete', { method: 'POST', data: { path } }),
	upload: (path: string, file: File, onProgress: (loaded: number, total: number) => void, signal?: AbortSignal) =>
		uploadFile(`/api/upload?path=${q(path)}&name=${q(file.name)}`, file, ({ loaded, total }) => onProgress(loaded, total), signal),
	/** Text body of a file for the in-app text preview (download route works for every extension). */
	readText: (path: string) => apiRequest<string>(`/download?path=${q(path)}`, { responseType: 'text' }),
	downloadUrl: (path: string) => `/download?path=${q(path)}`,
	previewUrl: (path: string) => `/preview?path=${q(path)}`,
	zipUrl: (path: string) => `/zip?path=${q(path)}`,
};
