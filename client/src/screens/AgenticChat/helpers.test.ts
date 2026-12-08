import { describe, expect, it } from 'vitest';
import { conversationOwner, eventCategory, filterEvents, groupConversations, MAX_EVENTS, mergeEvents } from './helpers';

describe('Agentic helpers', () => {
	it('groups conversations into Today, Yesterday and Earlier', () => {
		const now = new Date(2026, 11, 8, 15).getTime();
		const s = (ms: number) => ms / 1000;
		const groups = groupConversations(
			[
				{ id: 'a', title: 'A', updated_at: s(now - 3600_000) },
				{ id: 'b', title: 'B', updated_at: s(now - 20 * 3600_000) },
				{ id: 'c', title: 'C', updated_at: s(now - 10 * 86400_000) },
			],
			now,
		);
		expect(groups.map((g) => [g.label, g.items.map((i) => i.id)])).toEqual([
			['Today', ['a']],
			['Yesterday', ['b']],
			['Earlier', ['c']],
		]);
		expect(groupConversations([], now)).toEqual([]);
	});

	it('merges activity pages without duplicates and caps the buffer', () => {
		const first = mergeEvents([], [{ id: 1, message: 'a' }]);
		expect(
			mergeEvents(first, [
				{ id: 1, message: 'a' },
				{ id: 2, message: 'b' },
			]).map((e) => e.id),
		).toEqual([1, 2]);
		const many = Array.from({ length: MAX_EVENTS + 5 }, (_, i) => ({ id: i, message: String(i) }));
		expect(mergeEvents([], many)).toHaveLength(MAX_EVENTS);
	});

	it('categorizes and filters events like the legacy log view', () => {
		const events = [
			{ id: 1, message: 'Request received', stage: 'request', level: 'INFO' },
			{ id: 2, message: 'Tokenizing', stage: 'tokenization', level: 'DEBUG' },
			{ id: 3, message: 'Failed', stage: 'failure', level: 'ERROR' },
		];
		expect(eventCategory(events[1])).toBe('tokenization');
		expect(filterEvents(events, { level: 'ERROR', category: 'all', query: '' }).map((e) => e.id)).toEqual([3]);
		expect(filterEvents(events, { level: 'all', category: 'request', query: 'received' }).map((e) => e.id)).toEqual([1]);
	});

	it('creates and reuses a valid conversation owner id', () => {
		window.localStorage.setItem('myforever-conversation-owner', 'bad');
		const owner = conversationOwner();
		expect(owner).toMatch(/^[a-f0-9]{48}$/);
		expect(conversationOwner()).toBe(owner);
	});
});
