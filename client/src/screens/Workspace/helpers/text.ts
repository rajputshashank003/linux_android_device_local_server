/** UTF-8 byte length (the unit the server limits clipboard text by). */
export function byteLength(text: string): number {
	return new TextEncoder().encode(text).length;
}

export function initialsOf(name: string): string {
	const words = name
		.trim()
		.split(/[\s._-]+/)
		.filter(Boolean);
	if (!words.length) return '?';
	return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase();
}

/** Stable small palette index for avatars. */
export function toneOf(name: string, tones = 4): number {
	let hash = 0;
	for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
	return hash % tones;
}

export function clockTime(value: unknown): string {
	const date = new Date(String(value ?? ''));
	return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const CHAT_NAME_RE = /^[A-Za-z0-9_. -]{2,24}$/;
export const CHAT_MAX_TEXT = 500;
