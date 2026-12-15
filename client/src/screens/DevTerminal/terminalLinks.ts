/**
 * Clickable http(s) links in terminal output (what xterm's web-links addon does), on xterm's own link-provider API,
 * so no extra vendored script is needed. Links open in a new tab without access back to this page.
 * Only single-line links are found; a URL the terminal wrapped across lines is matched up to the line end.
 */

export type LinkMatch = { url: string; start: number; end: number };

const URL_PATTERN = /\bhttps?:\/\/[^\s"'<>`]+/gi;
/** Characters that usually end a sentence or wrap a link rather than belong to it. */
const TRAILING = /[.,;:!?)\]}>'"]+$/;

/** Every link in one line of text, as 1-based inclusive columns (xterm's link ranges). */
export const find_links = (line: string): LinkMatch[] => {
	const found: LinkMatch[] = [];
	for (const match of line.matchAll(URL_PATTERN)) {
		let url = match[0];
		// Keep a closing bracket that has its opening one inside the URL (e.g. Wikipedia links).
		const trimmed = url.replace(TRAILING, (tail) => {
			const opens = (url.match(/\(/g) ?? []).length;
			const closes = (url.match(/\)/g) ?? []).length;
			return tail.startsWith(')') && opens >= closes ? ')' + tail.slice(1).replace(TRAILING, '') : '';
		});
		url = trimmed;
		if (url.length <= 'https://'.length) continue;
		const start = (match.index ?? 0) + 1;
		found.push({ url, start, end: start + url.length - 1 });
	}
	return found;
};

/** Opens a link safely in a new tab; nothing else is ever opened. */
export const open_link = (url: string): void => {
	if (!/^https?:\/\//i.test(url)) return;
	window.open(url, '_blank', 'noopener,noreferrer');
};

type BufferLine = { translateToString(trimRight?: boolean): string };
type LinkTerminal = {
	buffer: { active: { getLine(y: number): BufferLine | undefined } };
	registerLinkProvider?(provider: { provideLinks(y: number, callback: (links: unknown[] | undefined) => void): void }): { dispose(): void };
};

/** Registers the provider; returns its disposer (a no-op on an xterm without the API). */
export const register_terminal_links = (term: LinkTerminal): (() => void) => {
	if (!term.registerLinkProvider) return () => undefined;
	const registration = term.registerLinkProvider({
		provideLinks: (y, callback) => {
			const line = term.buffer.active.getLine(y - 1)?.translateToString(true) ?? '';
			const links = find_links(line).map(({ url, start, end }) => ({
				range: { start: { x: start, y }, end: { x: end, y } },
				text: url,
				decorations: { underline: true, pointerCursor: true },
				activate: (event: MouseEvent) => {
					// Plain clicks select text as usual in some setups; any click on a link opens it here.
					event.preventDefault?.();
					open_link(url);
				},
			}));
			callback(links.length ? links : undefined);
		},
	});
	return () => registration.dispose();
};
