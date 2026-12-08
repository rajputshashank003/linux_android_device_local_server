import type { FileEntry } from '../../../utils/api_request/files';

export type FileKind = 'folder' | 'image' | 'video' | 'audio' | 'pdf' | 'markdown' | 'text' | 'code' | 'archive' | 'other';
export type SortKey = 'name-asc' | 'name-desc' | 'size-desc' | 'size-asc' | 'modified-desc' | 'modified-asc';

export const SORT_OPTIONS: Array<{ value: SortKey; label: string }> = [
	{ value: 'name-asc', label: 'Name A–Z' },
	{ value: 'name-desc', label: 'Name Z–A' },
	{ value: 'modified-desc', label: 'Newest first' },
	{ value: 'modified-asc', label: 'Oldest first' },
	{ value: 'size-desc', label: 'Largest first' },
	{ value: 'size-asc', label: 'Smallest first' },
];

const IMAGE = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'avif', 'bmp', 'heic'];
const VIDEO = ['mp4', 'webm', 'ogv', 'mov', 'mkv', 'avi'];
const AUDIO = ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac'];
const MARKDOWN = ['md', 'markdown'];
const TEXT = ['txt', 'csv', 'log', 'json', 'yml', 'yaml', 'xml', 'ini', 'toml', 'env', 'conf'];
const CODE = [
	'py',
	'js',
	'jsx',
	'ts',
	'tsx',
	'html',
	'htm',
	'css',
	'scss',
	'sh',
	'go',
	'rs',
	'java',
	'kt',
	'c',
	'h',
	'cpp',
	'rb',
	'php',
	'sql',
];
const ARCHIVE = ['zip', 'tar', 'gz', 'tgz', 'rar', '7z', 'bz2', 'xz'];

/** Extensions the server streams inline on `/preview` (PREVIEW_TYPES in server.py). */
const SERVER_INLINE = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'mp4', 'webm', 'ogv', 'mp3', 'wav', 'ogg', 'm4a', 'pdf'];
/** Text shown in the preview is capped so a huge log cannot freeze the page. */
export const TEXT_PREVIEW_LIMIT = 2 * 1024 * 1024;

export function extensionOf(name: string): string {
	const dot = name.lastIndexOf('.');
	return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

export function fileKind(name: string, folder = false): FileKind {
	if (folder) return 'folder';
	const ext = extensionOf(name);
	if (IMAGE.includes(ext)) return 'image';
	if (VIDEO.includes(ext)) return 'video';
	if (AUDIO.includes(ext)) return 'audio';
	if (ext === 'pdf') return 'pdf';
	if (MARKDOWN.includes(ext)) return 'markdown';
	if (TEXT.includes(ext)) return 'text';
	if (CODE.includes(ext)) return 'code';
	if (ARCHIVE.includes(ext)) return 'archive';
	return 'other';
}

/** How the preview modal renders a file, or null when only Download is offered. */
export function previewMode(
	item: Pick<FileEntry, 'name' | 'folder' | 'size'>,
): 'image' | 'video' | 'audio' | 'pdf' | 'markdown' | 'text' | null {
	if (item.folder) return null;
	const kind = fileKind(item.name);
	const ext = extensionOf(item.name);
	if (['image', 'video', 'audio', 'pdf'].includes(kind))
		return SERVER_INLINE.includes(ext) ? (kind as 'image' | 'video' | 'audio' | 'pdf') : null;
	if (kind === 'markdown') return 'markdown';
	if (kind === 'text' || kind === 'code') return 'text';
	return null;
}

export function isThumbnailable(item: Pick<FileEntry, 'name' | 'folder'>): boolean {
	return !item.folder && fileKind(item.name) === 'image' && SERVER_INLINE.includes(extensionOf(item.name));
}

function time(value: string): number {
	const parsed = Date.parse(value);
	return Number.isNaN(parsed) ? 0 : parsed;
}

/** Folders always come first; ties fall back to a natural, case-insensitive name order. */
export function sortItems(items: FileEntry[], sort: SortKey): FileEntry[] {
	const byName = (a: FileEntry, b: FileEntry) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
	const compare: Record<SortKey, (a: FileEntry, b: FileEntry) => number> = {
		'name-asc': byName,
		'name-desc': (a, b) => byName(b, a),
		'size-desc': (a, b) => (b.size ?? 0) - (a.size ?? 0) || byName(a, b),
		'size-asc': (a, b) => (a.size ?? 0) - (b.size ?? 0) || byName(a, b),
		'modified-desc': (a, b) => time(b.modified) - time(a.modified) || byName(a, b),
		'modified-asc': (a, b) => time(a.modified) - time(b.modified) || byName(a, b),
	};
	return [...items].sort((a, b) => Number(b.folder) - Number(a.folder) || compare[sort](a, b));
}

/** Mirrors `safe_leaf` in server.py so bad names are caught before the request. */
export function validateName(value: string): string | null {
	const name = value.trim();
	if (!name) return 'Enter a name.';
	if (name === '.' || name === '..') return 'That name is reserved.';
	if (/[/\\]/.test(name)) return 'Names cannot contain / or \\.';
	if ([...name].some((ch) => ch.charCodeAt(0) < 32)) return 'Names cannot contain control characters.';
	if (name.length > 255) return 'Keep names under 255 characters.';
	return null;
}

export function parentOf(path: string): string {
	const index = path.lastIndexOf('/');
	return index < 0 ? '' : path.slice(0, index);
}

export function crumbsOf(path: string): Array<{ name: string; path: string }> {
	const parts = path.split('/').filter(Boolean);
	return parts.map((name, index) => ({ name, path: parts.slice(0, index + 1).join('/') }));
}
