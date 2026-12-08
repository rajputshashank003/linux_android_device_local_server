import { describe, expect, it } from 'vitest';
import { ensureStylesheet, XTERM_STYLESHEET } from './xtermAssets';

describe('ensureStylesheet', () => {
	it('adds the xterm stylesheet link exactly once', () => {
		ensureStylesheet();
		ensureStylesheet();
		expect(document.querySelectorAll(`link[href="${XTERM_STYLESHEET}"]`)).toHaveLength(1);
	});
});
