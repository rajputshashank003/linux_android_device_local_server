import { describe, expect, it } from 'vitest';
import type { ClipboardItem } from '../../../utils/api_request/clipboard';
import { entryName, fitsView, splitMatches } from './clipboard';

describe('splitMatches', () => {
	it('splits case-insensitively and keeps the original casing', () => {
		expect(splitMatches('Hello hello HELLO', 'hello')).toEqual([
			{ text: 'Hello', match: true },
			{ text: ' ', match: false },
			{ text: 'hello', match: true },
			{ text: ' ', match: false },
			{ text: 'HELLO', match: true },
		]);
	});

	it('handles Unicode and regular-expression characters literally', () => {
		expect(splitMatches('Ärger (a+b)', 'ä')).toEqual([
			{ text: 'Ä', match: true },
			{ text: 'rger (a+b)', match: false },
		]);
		expect(splitMatches('x (a+b) y', '(a+b)')).toEqual([
			{ text: 'x ', match: false },
			{ text: '(a+b)', match: true },
			{ text: ' y', match: false },
		]);
	});

	it('returns the text unchanged without a query, and nothing for empty text', () => {
		expect(splitMatches('abc', '  ')).toEqual([{ text: 'abc', match: false }]);
		expect(splitMatches('', 'a')).toEqual([]);
	});
});

describe('entryName', () => {
	it('prefers the title, then the first non-empty line', () => {
		expect(entryName({ title: 'Mine', autoTitle: 'auto', preview: 'text' })).toBe('“Mine”');
		expect(entryName({ title: '', autoTitle: '', preview: '\n  first\nsecond' })).toBe('“first”');
		expect(entryName({ title: '', autoTitle: '', preview: '' })).toBe('empty entry');
	});
});

describe('fitsView', () => {
	const entry = { pinned: false, folderId: 3 } as ClipboardItem;
	it('matches each view', () => {
		expect(fitsView(entry, 'all', null)).toBe(true);
		expect(fitsView(entry, 'pinned', null)).toBe(false);
		expect(fitsView(entry, 'unfiled', null)).toBe(false);
		expect(fitsView(entry, 'folder', 3)).toBe(true);
		expect(fitsView(entry, 'folder', 4)).toBe(false);
	});
});
