import type { ClipboardItem, ClipboardView } from '../../../utils/api_request/clipboard';

export function errorMessage(cause: unknown): string {
	return cause instanceof Error ? cause.message : 'Request failed.';
}

export function errorStatus(cause: unknown): number | undefined {
	return cause && typeof cause === 'object' ? (cause as { status?: number }).status : undefined;
}

/** Writes text to this device's clipboard, falling back to selecting `field` and `execCommand('copy')`. */
export async function copyToDevice(text: string, field: HTMLTextAreaElement | null): Promise<void> {
	try {
		await navigator.clipboard.writeText(text);
	} catch {
		if (!field) throw new Error('Copy was blocked by this browser.');
		field.focus();
		field.select();
		if (!document.execCommand?.('copy')) throw new Error('Copy was blocked by this browser. Select the text and copy it manually.');
	}
}

/** The title shown for an entry: its custom title, else the automatic one. */
export function displayTitle(item: Pick<ClipboardItem, 'title' | 'autoTitle'>): string {
	return item.title || item.autoTitle || '';
}

/** A short, distinct accessible name for an entry: its title, else its first non-empty line. */
export function entryName(item: Pick<ClipboardItem, 'title' | 'autoTitle' | 'preview'>): string {
	const line = displayTitle(item) || (item.preview.split('\n').find((part) => part.trim()) ?? '');
	const text = line.trim();
	if (!text) return 'empty entry';
	return `“${text.length > 40 ? `${text.slice(0, 40)}…` : text}”`;
}

/** Whether an entry still belongs in the view after a local change (used for optimistic updates). */
export function fitsView(item: ClipboardItem, view: ClipboardView, folderId: number | null): boolean {
	if (view === 'pinned') return item.pinned;
	if (view === 'unfiled') return item.folderId === null;
	if (view === 'folder') return item.folderId === folderId;
	return true;
}

export type TextPart = { text: string; match: boolean };

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Splits text into matching and non-matching parts, case-insensitively (Unicode aware). */
export function splitMatches(text: string, query: string): TextPart[] {
	const needle = query.trim();
	if (!needle || !text) return text ? [{ text, match: false }] : [];
	const pattern = new RegExp(escapeRegExp(needle), 'giu');
	const parts: TextPart[] = [];
	let last = 0;
	for (const found of text.matchAll(pattern)) {
		const start = found.index ?? 0;
		if (start > last) parts.push({ text: text.slice(last, start), match: false });
		parts.push({ text: found[0], match: true });
		last = start + found[0].length;
	}
	if (last < text.length) parts.push({ text: text.slice(last), match: false });
	return parts;
}
