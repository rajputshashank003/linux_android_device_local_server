import type { ClipboardFolder } from './api_request/clipboard';

/** A context source picked with "@" in an agent composer. Sent to the server as structured data, never parsed from text. */
export type ClipboardScope = 'all' | 'pinned' | 'unfiled' | 'folder';
export type ContextMention = { source: 'clipboard'; scope: ClipboardScope; folderId?: number; label: string };
export type MentionRequest = { source: 'clipboard'; scope: ClipboardScope; folderId?: number };
export type MentionTrigger = { start: number; query: string };

/** Matches the server limit (context_mentions.MAX_MENTIONS). */
export const MAX_MENTIONS = 3;

/** The "@word" being typed just before the caret, or null. "@" must start the text or follow whitespace. */
export const mention_trigger = (text: string, caret: number): MentionTrigger | null => {
	const before = text.slice(0, caret);
	const match = /(^|\s)@([^\s@]{0,40})$/.exec(before);
	if (!match) return null;
	return { start: before.length - match[2].length - 1, query: match[2] };
};

const BASE_OPTIONS: ContextMention[] = [
	{ source: 'clipboard', scope: 'all', label: 'Clipboard' },
	{ source: 'clipboard', scope: 'pinned', label: 'Clipboard · Pinned' },
	{ source: 'clipboard', scope: 'unfiled', label: 'Clipboard · Unsorted' },
];

export const mention_key = (mention: Pick<ContextMention, 'source' | 'scope' | 'folderId'>): string =>
	`${mention.source}:${mention.scope}:${mention.folderId ?? ''}`;

/** Menu options for a query, folders after the fixed scopes, already-picked mentions left out. */
export const mention_options = (folders: ClipboardFolder[], query: string, picked: ContextMention[]): ContextMention[] => {
	const needle = query.trim().toLowerCase();
	const taken = new Set(picked.map(mention_key));
	const all = [
		...BASE_OPTIONS,
		...folders.map((folder): ContextMention => ({
			source: 'clipboard',
			scope: 'folder',
			folderId: folder.id,
			label: `Clipboard · ${folder.name}`,
		})),
	];
	return all.filter((option) => !taken.has(mention_key(option)) && (!needle || option.label.toLowerCase().includes(needle)));
};

/** Draft text with the typed "@query" removed. */
export const remove_trigger = (text: string, trigger: MentionTrigger): { text: string; caret: number } => {
	const end = trigger.start + 1 + trigger.query.length;
	const next = text.slice(0, trigger.start) + text.slice(end).replace(/^ /, '');
	return { text: next, caret: trigger.start };
};

export const to_mention_requests = (mentions: ContextMention[]): MentionRequest[] =>
	mentions.map(({ source, scope, folderId }) => (scope === 'folder' ? { source, scope, folderId } : { source, scope }));
