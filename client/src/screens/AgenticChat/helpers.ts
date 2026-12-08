import type { ActivityEvent, Conversation } from '../../utils/api_request/agent';
import { readStorage, STORAGE_KEYS, writeStorage } from '../../utils/storage';

export const MAX_CHARS = 1800;
export const MAX_ATTACHMENTS = 6;
export const MAX_EVENTS = 400;
export const SUGGESTIONS = [
	'Summarize the newest documents in Shared',
	'What can you do with my files?',
	'Draft a short checklist for today',
] as const;

const OWNER_PATTERN = /^[A-Za-z0-9_-]{32,64}$/;

/** Browser-scoped conversation owner id shared with the legacy UI (app_db OWNER_RE). */
export const conversationOwner = (): string => {
	const saved = readStorage(STORAGE_KEYS.conversationOwner);
	if (OWNER_PATTERN.test(saved)) return saved;
	const bytes = new Uint8Array(24);
	crypto.getRandomValues(bytes);
	const owner = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
	writeStorage(STORAGE_KEYS.conversationOwner, owner);
	return owner;
};

export const newRequestId = (): string => {
	const bytes = new Uint8Array(16);
	crypto.getRandomValues(bytes);
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
};

export type ConversationGroup = { label: 'Today' | 'Yesterday' | 'Earlier'; items: Conversation[] };

/** Group by `updated_at` (epoch seconds) into Today / Yesterday / Earlier, keeping server order. */
export const groupConversations = (items: Conversation[], now: number = Date.now()): ConversationGroup[] => {
	const start = new Date(now);
	start.setHours(0, 0, 0, 0);
	const today = start.getTime();
	const yesterday = today - 86_400_000;
	const groups: ConversationGroup[] = [
		{ label: 'Today', items: [] },
		{ label: 'Yesterday', items: [] },
		{ label: 'Earlier', items: [] },
	];
	for (const item of items) {
		const at = (item.updated_at ?? item.created_at ?? 0) * 1000;
		groups[at >= today ? 0 : at >= yesterday ? 1 : 2].items.push(item);
	}
	return groups.filter((group) => group.items.length);
};

export type ActivityCategory = 'request' | 'inference' | 'prompt' | 'tokenization' | 'generation' | 'tools' | 'memory' | 'files' | 'api';
export const ACTIVITY_CATEGORIES: ActivityCategory[] = [
	'request',
	'inference',
	'prompt',
	'tokenization',
	'generation',
	'tools',
	'memory',
	'files',
	'api',
];

/** Legacy categoryForEvent. */
export const eventCategory = (event: ActivityEvent): ActivityCategory => {
	const stage = String(event.stage ?? '').toLowerCase();
	const source = String(event.source ?? '').toLowerCase();
	if (['request', 'validation', 'complete', 'failure', 'lifecycle'].includes(stage)) return 'request';
	if (stage === 'model-selection' || stage === 'preflight' || stage === 'inference') return 'inference';
	if (stage === 'prompt') return 'prompt';
	if (stage === 'tokenization') return 'tokenization';
	if (stage === 'generation' || stage === 'response') return 'generation';
	if (stage === 'tools' || source === 'tool') return 'tools';
	if (stage === 'memory') return 'memory';
	if (stage === 'files') return 'files';
	return 'api';
};

export type ActivityFilters = { level: string; category: string; query: string };

export const filterEvents = (events: ActivityEvent[], filters: ActivityFilters): ActivityEvent[] => {
	const query = filters.query.trim().toLowerCase();
	return events.filter(
		(event) =>
			(filters.level === 'all' || event.level === filters.level) &&
			(filters.category === 'all' || eventCategory(event) === filters.category) &&
			(!query ||
				`${event.timestamp ?? ''} ${event.level ?? ''} ${event.source ?? ''} ${event.stage ?? ''} ${event.message} ${JSON.stringify(event.metadata ?? {})}`
					.toLowerCase()
					.includes(query)),
	);
};

/** Merge a page of events into the list: dedupe by id, keep order, cap at MAX_EVENTS. */
export const mergeEvents = (current: ActivityEvent[], incoming: ActivityEvent[]): ActivityEvent[] => {
	if (!incoming.length) return current;
	const seen = new Set(current.map((event) => event.id));
	const next = [...current, ...incoming.filter((event) => !seen.has(event.id))];
	return next.length > MAX_EVENTS ? next.slice(-MAX_EVENTS) : next;
};

export const eventState = (event: ActivityEvent): string => event.status || event.state || 'info';

export const eventLine = (event: ActivityEvent): string =>
	`${event.timestamp ?? ''} ${event.level ?? 'INFO'} ${event.source ?? 'app'} ${event.stage ?? ''} ${event.message}${
		event.metadata && Object.keys(event.metadata).length ? ` ${JSON.stringify(event.metadata)}` : ''
	}`.trim();

export const clockTime = (value?: number | string): string => {
	if (value == null || value === '') return '';
	const date = typeof value === 'number' ? new Date(value < 1e12 ? value * 1000 : value) : new Date(value);
	return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
};
