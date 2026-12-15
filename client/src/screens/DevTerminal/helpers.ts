import type { TerminalSession } from '../../utils/api_request/terminal';
import {
	CURSOR_STYLES,
	EXTRA_KEYS_MODES,
	FONT_FAMILIES,
	RENDERER_MODES,
	SCROLLBACK_OPTIONS,
	TERMINAL_THEMES,
	type TerminalThemeId,
} from './themes';

/* ---------- Keys ---------- */

export const extraKeySequences: Record<string, string> = {
	ESC: '\x1b',
	TAB: '\t',
	HOME: '\x1b[H',
	END: '\x1b[F',
	PGUP: '\x1b[5~',
	PGDN: '\x1b[6~',
	UP: '\x1b[A',
	DOWN: '\x1b[B',
	LEFT: '\x1b[D',
	RIGHT: '\x1b[C',
	SLASH: '/',
	MINUS: '-',
	PIPE: '|',
	TILDE: '~',
};
export const extraShortcutSequences: Record<string, string> = { 'CTRL+C': '\x03', 'CTRL+D': '\x04', 'CTRL+Z': '\x1a' };

export type ExtraKey =
	| { kind: 'key'; id: string; label: string; aria: string }
	| { kind: 'modifier'; id: 'ctrl' | 'alt'; label: string; aria: string }
	| { kind: 'shortcut'; id: string; label: string; aria: string };

/** The Termux-style extra-keys row, grouped by dividers. */
export const EXTRA_KEY_GROUPS: ExtraKey[][] = [
	[
		{ kind: 'key', id: 'ESC', label: 'ESC', aria: 'Escape' },
		{ kind: 'key', id: 'TAB', label: 'TAB', aria: 'Tab' },
		{ kind: 'modifier', id: 'ctrl', label: 'CTRL', aria: 'Control modifier' },
		{ kind: 'modifier', id: 'alt', label: 'ALT', aria: 'Alt modifier' },
	],
	[
		{ kind: 'key', id: 'UP', label: '↑', aria: 'Up arrow' },
		{ kind: 'key', id: 'DOWN', label: '↓', aria: 'Down arrow' },
		{ kind: 'key', id: 'LEFT', label: '←', aria: 'Left arrow' },
		{ kind: 'key', id: 'RIGHT', label: '→', aria: 'Right arrow' },
	],
	[
		{ kind: 'key', id: 'HOME', label: 'HOME', aria: 'Home' },
		{ kind: 'key', id: 'END', label: 'END', aria: 'End' },
		{ kind: 'key', id: 'PGUP', label: 'PGUP', aria: 'Page up' },
		{ kind: 'key', id: 'PGDN', label: 'PGDN', aria: 'Page down' },
	],
	[
		{ kind: 'key', id: 'SLASH', label: '/', aria: 'Slash' },
		{ kind: 'key', id: 'MINUS', label: '-', aria: 'Minus' },
		{ kind: 'key', id: 'PIPE', label: '|', aria: 'Pipe' },
		{ kind: 'key', id: 'TILDE', label: '~', aria: 'Tilde' },
	],
	[
		{ kind: 'shortcut', id: 'CTRL+C', label: '^C', aria: 'Control C (interrupt)' },
		{ kind: 'shortcut', id: 'CTRL+D', label: '^D', aria: 'Control D (end of input)' },
		{ kind: 'shortcut', id: 'CTRL+Z', label: '^Z', aria: 'Control Z (suspend)' },
	],
];

/** Applies sticky CTRL/ALT modifiers to the next key, matching xterm's modifier encoding (legacy parity). */
export const modifiedTerminalInput = (data: string, ctrl: boolean, alt: boolean): string => {
	if (!ctrl && !alt) return data;
	const mod = 1 + (alt ? 2 : 0) + (ctrl ? 4 : 0);
	const cursor: Record<string, string> = {
		'\x1b[A': 'A',
		'\x1bOA': 'A',
		'\x1b[B': 'B',
		'\x1bOB': 'B',
		'\x1b[C': 'C',
		'\x1bOC': 'C',
		'\x1b[D': 'D',
		'\x1bOD': 'D',
		'\x1b[H': 'H',
		'\x1bOH': 'H',
		'\x1b[1~': 'H',
		'\x1b[F': 'F',
		'\x1bOF': 'F',
		'\x1b[4~': 'F',
	};
	if (cursor[data]) return `\x1b[1;${mod}${cursor[data]}`;
	if (data === '\x1b[5~') return `\x1b[5;${mod}~`;
	if (data === '\x1b[6~') return `\x1b[6;${mod}~`;
	if (ctrl && data.length === 1) {
		const c = data.toLowerCase().charCodeAt(0);
		const code =
			c >= 97 && c <= 122
				? c - 96
				: ({ ' ': 0, '@': 0, '[': 27, '\\': 28, ']': 29, '^': 30, _: 31, '?': 127 } as Record<string, number>)[data];
		if (code !== undefined) return (alt ? '\x1b' : '') + String.fromCharCode(code);
	}
	return (alt ? '\x1b' : '') + data;
};

/* ---------- Input chunking ---------- */

/** Server limit is MAX_INPUT = 64 KiB per message; 16 KiB frames keep large pastes fast and well under it. */
export const INPUT_CHUNK_BYTES = 16384;

const utf8Size = (point: number): number => (point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4);

/**
 * Splits terminal input into ordered chunks of at most `maxBytes` UTF-8 bytes.
 * Iterates by code point, so surrogate pairs and multi-byte characters are never split.
 */
export const splitTerminalInput = (data: string, maxBytes = INPUT_CHUNK_BYTES): string[] => {
	const chunks: string[] = [];
	let chunk = '';
	let bytes = 0;
	for (const char of data) {
		const size = utf8Size(char.codePointAt(0) ?? 0);
		if (bytes && bytes + size > maxBytes) {
			chunks.push(chunk);
			chunk = '';
			bytes = 0;
		}
		chunk += char;
		bytes += size;
	}
	if (chunk) chunks.push(chunk);
	return chunks;
};

export const utf8Length = (data: string): number => {
	let total = 0;
	for (const char of data) total += utf8Size(char.codePointAt(0) ?? 0);
	return total;
};

export const countLines = (text: string): number => text.replace(/(\r\n|\r|\n)$/, '').split(/\r\n|\r|\n/).length;
export const hasNewline = (text: string): boolean => /[\r\n]/.test(text);

/* ---------- Reconnect ---------- */

export const MAX_BACKOFF_MS = 30000;

/** Capped exponential backoff (legacy: 750ms × 1.8^n, max 30 s) plus up to 600ms of jitter. */
export const backoffDelay = (attempt: number, random: () => number = Math.random): number =>
	Math.min(MAX_BACKOFF_MS, 750 * Math.pow(1.8, Math.max(0, attempt))) + Math.floor(random() * 600);

/**
 * Chooses the replay cursor for an attach frame. The server closes the socket with "Invalid cursor"
 * when the cursor is ahead of the session sequence, so anything out of range falls back to a full replay.
 */
export const resolveAttachCursor = (rendered: number, serverSequence: unknown): number => {
	if (!Number.isSafeInteger(rendered) || rendered <= 0) return 0;
	if (typeof serverSequence !== 'number' || !Number.isSafeInteger(serverSequence)) return rendered;
	return rendered > serverSequence ? 0 : rendered;
};

/** Reads the big-endian uint64 sequence prefix of a binary PTY frame. */
export const readFrameSequence = (bytes: Uint8Array): number | null => {
	if (bytes.length < 8) return null;
	const value = Number(new DataView(bytes.buffer, bytes.byteOffset, 8).getBigUint64(0, false));
	return Number.isSafeInteger(value) ? value : null;
};

/* ---------- Sessions ---------- */

const TERMUX_HOME = '/data/data/com.termux/files/home';

/** The server reports this when it cannot read a shell's folder (e.g. no /proc outside Linux/Android). */
const UNKNOWN_CWD = 'Unavailable';

export const shortenCwd = (cwd: string | null | undefined): string => {
	if (!cwd || cwd === UNKNOWN_CWD) return '';
	if (cwd === TERMUX_HOME) return '~';
	if (cwd.startsWith(`${TERMUX_HOME}/`)) return `~${cwd.slice(TERMUX_HOME.length)}`;
	return cwd;
};

export const cwdName = (cwd: string | null | undefined): string => {
	const short = shortenCwd(cwd);
	if (!short || short === '~' || short === '/') return short;
	return short.split('/').filter(Boolean).pop() ?? short;
};

/** Running sessions, oldest first, so "Shell 1" stays stable between refreshes. */
export const runningSessions = (sessions: TerminalSession[]): TerminalSession[] =>
	sessions.filter((item) => item.state === 'running').sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));

/**
 * Picks the session to open on load: saved one, else the first one no other tab controls, else the first.
 * `exclude` holds sessions another pane of this page already uses (never pick those: one controller per session).
 */
export const pickInitialSession = (sessions: TerminalSession[], saved: string, exclude: readonly string[] = []): string => {
	const candidates = sessions.filter((item) => !exclude.includes(item.id));
	return pickFreeSession(candidates, saved) || (candidates[0]?.id ?? '');
};

/** Like `pickInitialSession`, but only a saved or uncontrolled session: '' means "start a new shell instead". */
export const pickFreeSession = (sessions: TerminalSession[], saved: string, exclude: readonly string[] = []): string => {
	const candidates = sessions.filter((item) => !exclude.includes(item.id));
	if (saved && candidates.some((item) => item.id === saved)) return saved;
	return candidates.find((item) => !item.connected)?.id ?? '';
};

/** After a pane's session ends: a free session, else any one the other pane does not hold, else none. */
export const nextSessionAfterRemoval = (remaining: TerminalSession[], heldByOther: string): string =>
	pickInitialSession(remaining, '', heldByOther ? [heldByOther] : []);

/* ---------- Settings ---------- */

export type CursorStyle = (typeof CURSOR_STYLES)[number];
export type ExtraKeysMode = (typeof EXTRA_KEYS_MODES)[number];
export type RendererMode = (typeof RENDERER_MODES)[number];
export type TerminalSettings = {
	fontSize: number;
	fontFamily: string;
	scrollback: number;
	cursorBlink: boolean;
	cursorStyle: CursorStyle;
	theme: TerminalThemeId;
	extraKeysMode: ExtraKeysMode;
	renderer: RendererMode;
};

export const FONT_SIZE_MIN = 10;
export const FONT_SIZE_MAX = 28;
export const SETTINGS_STORAGE_KEY = 'myforever-dev-terminal-settings';

export const DEFAULT_SETTINGS: TerminalSettings = {
	fontSize: 14,
	fontFamily: FONT_FAMILIES[0].value,
	scrollback: 10000,
	cursorBlink: true,
	cursorStyle: 'block',
	theme: 'midnight',
	extraKeysMode: 'auto',
	renderer: 'auto',
};

export const clampFontSize = (value: number): number =>
	Number.isFinite(value) ? Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, Math.round(value))) : DEFAULT_SETTINGS.fontSize;

const pick = <T>(allowed: readonly T[], value: unknown, fallback: T): T => (allowed.includes(value as T) ? (value as T) : fallback);

/** Validates stored settings field by field; unknown or invalid values fall back to defaults. */
export const normalizeSettings = (raw: unknown): TerminalSettings => {
	const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
	const size = Number(value.fontSize);
	return {
		fontSize: Number.isFinite(size) && size > 0 ? clampFontSize(size) : DEFAULT_SETTINGS.fontSize,
		fontFamily: pick(
			FONT_FAMILIES.map((item) => item.value as string),
			value.fontFamily,
			DEFAULT_SETTINGS.fontFamily,
		),
		scrollback: pick<number>(SCROLLBACK_OPTIONS, Number(value.scrollback), DEFAULT_SETTINGS.scrollback),
		cursorBlink: typeof value.cursorBlink === 'boolean' ? value.cursorBlink : DEFAULT_SETTINGS.cursorBlink,
		cursorStyle: pick(CURSOR_STYLES, value.cursorStyle, DEFAULT_SETTINGS.cursorStyle),
		theme: pick(Object.keys(TERMINAL_THEMES) as TerminalThemeId[], value.theme, DEFAULT_SETTINGS.theme),
		// The classic Dev page stores a boolean `extraKeys`; honour an explicit "off" from it.
		extraKeysMode: pick(EXTRA_KEYS_MODES, value.extraKeysMode, value.extraKeys === false ? 'off' : DEFAULT_SETTINGS.extraKeysMode),
		renderer: pick(RENDERER_MODES, value.renderer, DEFAULT_SETTINGS.renderer),
	};
};

export const parseStoredSettings = (stored: string): Record<string, unknown> => {
	try {
		const value = JSON.parse(stored || '{}') as unknown;
		return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
	} catch {
		return {};
	}
};

/** Merges settings into the stored JSON without dropping fields other pages (the classic Dev page) keep there. */
export const serializeSettings = (stored: string, settings: TerminalSettings): string =>
	JSON.stringify({ ...parseStoredSettings(stored), ...settings });

export const showExtraKeys = (mode: ExtraKeysMode, touch: boolean): boolean => mode === 'on' || (mode === 'auto' && touch);

/* ---------- Touch scrolling ---------- */

/** Converts a finger movement into whole terminal lines, carrying the remainder (legacy parity). */
export const touchScrollStep = (delta: number, carry: number, rowHeight: number): { lines: number; remaining: number } => {
	const row = Math.max(1, rowHeight);
	const total = carry + delta;
	const lines = Math.trunc(total / row);
	return { lines, remaining: total - lines * row };
};

/* ---------- Labels ---------- */

/** Human labels for session tabs: "Shell 1 · project" instead of raw ids. */
export const sessionLabel = (index: number, cwd: string | null | undefined): string => {
	const name = cwdName(cwd);
	return name && name !== '~' ? `Shell ${index + 1} · ${name}` : `Shell ${index + 1}`;
};

export type BadgeTone = 'success' | 'warning' | 'danger' | 'plain' | 'info';

/** Connection badge text and tone for each connection status. */
export const CONNECTION_BADGES: Record<string, { label: string; tone: BadgeTone }> = {
	idle: { label: 'No session', tone: 'plain' },
	connecting: { label: 'Connecting…', tone: 'info' },
	connected: { label: 'Connected', tone: 'success' },
	reconnecting: { label: 'Reconnecting…', tone: 'warning' },
	offline: { label: 'Offline', tone: 'danger' },
	busy: { label: 'In use elsewhere', tone: 'warning' },
	taken: { label: 'Opened elsewhere', tone: 'warning' },
	ended: { label: 'Session ended', tone: 'plain' },
	auth: { label: 'Sign-in needed', tone: 'danger' },
	error: { label: 'Disconnected', tone: 'danger' },
};
