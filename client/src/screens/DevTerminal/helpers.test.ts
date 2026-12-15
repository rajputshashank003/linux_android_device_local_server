import { describe, expect, it } from 'vitest';
import {
	backoffDelay,
	clampFontSize,
	countLines,
	DEFAULT_SETTINGS,
	extraKeySequences,
	extraShortcutSequences,
	INPUT_CHUNK_BYTES,
	MAX_BACKOFF_MS,
	modifiedTerminalInput,
	normalizeSettings,
	nextSessionAfterRemoval,
	pickFreeSession,
	pickInitialSession,
	readFrameSequence,
	resolveAttachCursor,
	runningSessions,
	serializeSettings,
	sessionLabel,
	shortenCwd,
	showExtraKeys,
	splitTerminalInput,
	touchScrollStep,
	utf8Length,
} from './helpers';

describe('terminal key sequences', () => {
	it('maps control shortcuts to PTY control bytes', () => {
		expect(extraShortcutSequences['CTRL+C']).toBe('\x03');
		expect(extraShortcutSequences['CTRL+D']).toBe('\x04');
		expect(extraShortcutSequences['CTRL+Z']).toBe('\x1a');
	});
	it('applies sticky modifiers like xterm', () => {
		expect(extraKeySequences.UP).toBe('\x1b[A');
		expect(modifiedTerminalInput('\x1b[A', true, false)).toBe('\x1b[1;5A');
		expect(modifiedTerminalInput('\x1b[5~', false, true)).toBe('\x1b[5;3~');
		expect(modifiedTerminalInput('c', true, false)).toBe('\x03');
		expect(modifiedTerminalInput('x', false, true)).toBe('\x1bx');
		expect(modifiedTerminalInput('ls', false, false)).toBe('ls');
	});
});

describe('splitTerminalInput', () => {
	it('uses 16 KiB chunks', () => {
		expect(INPUT_CHUNK_BYTES).toBe(16384);
		const chunks = splitTerminalInput('a'.repeat(40000));
		expect(chunks.map((chunk) => chunk.length)).toEqual([16384, 16384, 7232]);
	});
	it('never splits surrogate pairs or multi-byte characters and keeps order', () => {
		const text = `${'a'.repeat(3)}😀é中${'b'.repeat(5)}`;
		const chunks = splitTerminalInput(text, 4);
		expect(chunks.join('')).toBe(text);
		for (const chunk of chunks) {
			expect(utf8Length(chunk)).toBeLessThanOrEqual(4);
			expect(chunk).not.toMatch(/[\uD800-\uDBFF]$/);
		}
		expect(chunks).toContain('😀');
	});
	it('handles empty input and counts UTF-8 bytes', () => {
		expect(splitTerminalInput('')).toEqual([]);
		expect(utf8Length('aé中😀')).toBe(1 + 2 + 3 + 4);
	});
});

describe('reconnect helpers', () => {
	it('caps exponential backoff and adds jitter', () => {
		expect(backoffDelay(0, () => 0)).toBe(750);
		expect(backoffDelay(1, () => 0)).toBe(1350);
		expect(backoffDelay(50, () => 0)).toBe(MAX_BACKOFF_MS);
		expect(backoffDelay(0, () => 0.999)).toBe(750 + 599);
	});
	it('resolves the attach cursor and falls back to a full replay when out of range', () => {
		expect(resolveAttachCursor(0, 100)).toBe(0);
		expect(resolveAttachCursor(80, 100)).toBe(80);
		expect(resolveAttachCursor(120, 100)).toBe(0);
		expect(resolveAttachCursor(120, undefined)).toBe(120);
		expect(resolveAttachCursor(Number.NaN, 5)).toBe(0);
	});
	it('reads the big-endian sequence prefix of binary frames', () => {
		const bytes = new Uint8Array(10);
		new DataView(bytes.buffer).setBigUint64(0, 123456789n, false);
		expect(readFrameSequence(bytes)).toBe(123456789);
		expect(readFrameSequence(new Uint8Array(4))).toBeNull();
	});
});

describe('session helpers', () => {
	const sessions = [
		{ id: 'b', state: 'running', createdAt: 2, connected: true },
		{ id: 'x', state: 'exited', createdAt: 0 },
		{ id: 'a', state: 'running', createdAt: 1, connected: true },
		{ id: 'c', state: 'running', createdAt: 3 },
	];
	it('keeps running sessions oldest first', () => {
		expect(runningSessions(sessions).map((item) => item.id)).toEqual(['a', 'b', 'c']);
	});
	it('picks the saved session, else one no other tab controls', () => {
		expect(pickInitialSession(sessions, 'b')).toBe('b');
		expect(pickInitialSession(runningSessions(sessions), 'gone')).toBe('c');
		expect(pickInitialSession([], '')).toBe('');
	});
	it('never picks a session the other pane holds (one controller per session)', () => {
		const running = runningSessions(sessions);
		expect(pickInitialSession(running, 'c', ['c'])).toBe('a'); // saved but held by the other pane
		expect(pickInitialSession(running, '', ['c'])).toBe('a'); // all others busy elsewhere: first one not excluded
		expect(pickInitialSession([running[2]], '', ['c'])).toBe('');
	});
	it('reports a free session only when one is saved or uncontrolled, so the second pane can start its own', () => {
		const running = runningSessions(sessions);
		expect(pickFreeSession(running, '', [])).toBe('c');
		expect(pickFreeSession(running, '', ['c'])).toBe('');
		expect(pickFreeSession(running, 'b', ['c'])).toBe('b');
		expect(pickFreeSession(running, 'c', ['c'])).toBe('');
	});
	it('chooses the next session after one ends, skipping the other pane', () => {
		const running = runningSessions(sessions);
		expect(nextSessionAfterRemoval(running, 'c')).toBe('a');
		expect(nextSessionAfterRemoval(running, '')).toBe('c');
		expect(nextSessionAfterRemoval([], '')).toBe('');
	});
	it('labels sessions with an index and folder instead of raw ids', () => {
		expect(sessionLabel(0, '/data/data/com.termux/files/home')).toBe('Shell 1');
		expect(sessionLabel(1, '/data/data/com.termux/files/home/projects/site')).toBe('Shell 2 · site');
		expect(shortenCwd('/data/data/com.termux/files/home/projects')).toBe('~/projects');
		expect(shortenCwd(null)).toBe('');
	});
	it('hides the folder when the server cannot read it (regression: "Shell 1 · Unavailable")', () => {
		expect(sessionLabel(0, 'Unavailable')).toBe('Shell 1');
		expect(shortenCwd('Unavailable')).toBe('');
	});
	it('counts pasted lines', () => {
		expect(countLines('a\nb\n')).toBe(2);
		expect(countLines('a\r\nb\rc')).toBe(3);
	});
});

describe('settings', () => {
	it('clamps font size to 10–28', () => {
		expect(clampFontSize(4)).toBe(10);
		expect(clampFontSize(40)).toBe(28);
		expect(clampFontSize(Number.NaN)).toBe(DEFAULT_SETTINGS.fontSize);
	});
	it('falls back per field and keeps a generous scrollback by default', () => {
		expect(DEFAULT_SETTINGS.scrollback).toBeGreaterThanOrEqual(10000);
		expect(normalizeSettings({ fontSize: 'x', theme: 'nope', scrollback: 3, cursorStyle: 'bar' })).toEqual({
			...DEFAULT_SETTINGS,
			cursorStyle: 'bar',
		});
		expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
	});
	it('defaults to GPU rendering and keeps only a known renderer value', () => {
		expect(DEFAULT_SETTINGS.renderer).toBe('auto');
		expect(normalizeSettings({}).renderer).toBe('auto'); // settings saved before this option existed
		expect(normalizeSettings({ renderer: 'compatible' }).renderer).toBe('compatible');
		expect(normalizeSettings({ renderer: 'canvas' }).renderer).toBe('auto');
	});
	it('reads the classic page "extraKeys: false" as off', () => {
		expect(normalizeSettings({ extraKeys: false }).extraKeysMode).toBe('off');
		expect(normalizeSettings({ extraKeys: false, extraKeysMode: 'on' }).extraKeysMode).toBe('on');
	});
	it('serialises without clobbering other stored fields', () => {
		const stored = JSON.stringify({ extraKeys: true, legacyOnly: 1, fontSize: 12 });
		const next = JSON.parse(serializeSettings(stored, { ...DEFAULT_SETTINGS, fontSize: 20 }));
		expect(next).toMatchObject({ legacyOnly: 1, extraKeys: true, fontSize: 20 });
		expect(JSON.parse(serializeSettings('not json', DEFAULT_SETTINGS)).theme).toBe(DEFAULT_SETTINGS.theme);
	});
	it('shows extra keys on touch devices in auto mode', () => {
		expect(showExtraKeys('auto', true)).toBe(true);
		expect(showExtraKeys('auto', false)).toBe(false);
		expect(showExtraKeys('on', false)).toBe(true);
		expect(showExtraKeys('off', true)).toBe(false);
	});
	it('turns finger movement into whole lines and carries the remainder', () => {
		expect(touchScrollStep(25, 0, 10)).toEqual({ lines: 2, remaining: 5 });
		expect(touchScrollStep(-7, -5, 10)).toEqual({ lines: -1, remaining: -2 });
	});
});
