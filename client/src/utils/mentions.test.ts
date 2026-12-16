import { describe, expect, it } from 'vitest';
import type { ClipboardFolder } from './api_request/clipboard';
import { mention_options, mention_trigger, remove_trigger, to_mention_requests, type ContextMention } from './mentions';

const FOLDERS: ClipboardFolder[] = [
	{ id: 3, name: 'Work', count: 2, created: null },
	{ id: 4, name: 'Ideas', count: 1, created: null },
];

describe('mention_trigger', () => {
	it('finds "@word" at the caret when "@" starts the text or follows whitespace', () => {
		expect(mention_trigger('@cl', 3)).toEqual({ start: 0, query: 'cl' });
		expect(mention_trigger('ask @', 5)).toEqual({ start: 4, query: '' });
		expect(mention_trigger('line\n@wor', 9)).toEqual({ start: 5, query: 'wor' });
	});

	it('ignores e-mail addresses, finished words and text after the caret', () => {
		expect(mention_trigger('me@example.com', 14)).toBeNull();
		expect(mention_trigger('@clip done', 10)).toBeNull();
		expect(mention_trigger('@clip', 0)).toBeNull();
		expect(mention_trigger('', 0)).toBeNull();
	});
});

describe('mention_options', () => {
	it('lists the fixed scopes then folders, filtered by the query', () => {
		expect(mention_options(FOLDERS, '', []).map((option) => option.label)).toEqual([
			'Clipboard',
			'Clipboard · Pinned',
			'Clipboard · Unsorted',
			'Clipboard · Work',
			'Clipboard · Ideas',
		]);
		expect(mention_options(FOLDERS, 'WOR', []).map((option) => option.folderId)).toEqual([3]);
		expect(mention_options(FOLDERS, 'zzz', [])).toEqual([]);
	});

	it('leaves out what is already picked', () => {
		const picked: ContextMention[] = [{ source: 'clipboard', scope: 'all', label: 'Clipboard' }];
		expect(mention_options([], '', picked).map((option) => option.scope)).toEqual(['pinned', 'unfiled']);
	});
});

describe('remove_trigger', () => {
	it('removes the typed "@query" and one following space', () => {
		expect(remove_trigger('summarise @clip  now', { start: 10, query: 'clip' })).toEqual({ text: 'summarise  now', caret: 10 });
		expect(remove_trigger('@', { start: 0, query: '' })).toEqual({ text: '', caret: 0 });
	});
});

describe('to_mention_requests', () => {
	it('drops labels and keeps folder ids only for folders', () => {
		expect(
			to_mention_requests([
				{ source: 'clipboard', scope: 'pinned', label: 'Clipboard · Pinned' },
				{ source: 'clipboard', scope: 'folder', folderId: 3, label: 'Clipboard · Work' },
			]),
		).toEqual([
			{ source: 'clipboard', scope: 'pinned' },
			{ source: 'clipboard', scope: 'folder', folderId: 3 },
		]);
	});
});
