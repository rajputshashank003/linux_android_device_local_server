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
export function modifiedTerminalInput(data: string, ctrl: boolean, alt: boolean): string {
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
}
