import { afterEach, describe, expect, it, vi } from 'vitest';
import { find_links, link_action, open_link, register_terminal_links } from './terminalLinks';

describe('find_links', () => {
	it('finds http and https links with 1-based inclusive columns', () => {
		expect(find_links('see https://example.com/a?b=1 now')).toEqual([{ url: 'https://example.com/a?b=1', start: 5, end: 29 }]);
		expect(find_links('http://127.0.0.1:8000/admin')).toEqual([{ url: 'http://127.0.0.1:8000/admin', start: 1, end: 27 }]);
	});

	it('drops sentence punctuation and wrapping brackets but keeps balanced ones', () => {
		expect(find_links('Open https://example.com.')[0].url).toBe('https://example.com');
		expect(find_links('(https://example.com/x)')[0].url).toBe('https://example.com/x');
		expect(find_links('https://en.wikipedia.org/wiki/Shell_(computing)')[0].url).toBe('https://en.wikipedia.org/wiki/Shell_(computing)');
		expect(find_links('"https://example.com"')[0].url).toBe('https://example.com');
	});

	it('finds several links and ignores other schemes and bare prefixes', () => {
		expect(find_links('a https://a.io b http://b.io').map((link) => link.url)).toEqual(['https://a.io', 'http://b.io']);
		expect(find_links('javascript:alert(1) ftp://x file:///etc https://')).toEqual([]);
	});
});

describe('open_link', () => {
	afterEach(() => vi.restoreAllMocks());

	it('opens http(s) in a new tab without opener access, and nothing else', () => {
		const open = vi.spyOn(window, 'open').mockReturnValue(null);
		open_link('https://example.com');
		open_link('javascript:alert(1)');
		expect(open).toHaveBeenCalledTimes(1);
		expect(open).toHaveBeenCalledWith('https://example.com', '_blank', 'noopener,noreferrer');
	});
});

describe('link_action', () => {
	it('opens only on Ctrl/Cmd-click with a mouse, and asks first on touch', () => {
		expect(link_action({ ctrlKey: false, metaKey: false }, false)).toBe('none');
		expect(link_action({ ctrlKey: true, metaKey: false }, false)).toBe('open');
		expect(link_action({ ctrlKey: false, metaKey: true }, false)).toBe('open');
		expect(link_action({ ctrlKey: false, metaKey: false }, true)).toBe('confirm');
	});
});

describe('register_terminal_links', () => {
	it('provides links for a buffer line and disposes', () => {
		const dispose = vi.fn();
		let provider: { provideLinks(y: number, cb: (links: unknown[] | undefined) => void): void } | undefined;
		const term = {
			buffer: { active: { getLine: (y: number) => (y === 0 ? { translateToString: () => 'go https://a.io' } : undefined) } },
			registerLinkProvider: (value: typeof provider) => {
				provider = value;
				return { dispose };
			},
		};
		const confirm = vi.fn();
		const stop = register_terminal_links(term as never, { confirm, touch: () => true });
		const seen: unknown[][] = [];
		provider?.provideLinks(1, (links) => seen.push(links ?? []));
		provider?.provideLinks(2, (links) => seen.push(links ?? []));
		expect(seen[0]).toEqual([expect.objectContaining({ text: 'https://a.io', range: { start: { x: 4, y: 1 }, end: { x: 15, y: 1 } } })]);
		expect(seen[1]).toEqual([]);
		const link = seen[0][0] as { activate: (event: Partial<MouseEvent>) => void };
		link.activate({ ctrlKey: false, metaKey: false, preventDefault: vi.fn() });
		expect(confirm).toHaveBeenCalledWith('https://a.io');
		stop();
		expect(dispose).toHaveBeenCalled();
	});

	it('is a no-op on an xterm without the link API', () => {
		expect(() => register_terminal_links({ buffer: { active: { getLine: () => undefined } } }, { confirm: vi.fn() })()).not.toThrow();
	});
});
