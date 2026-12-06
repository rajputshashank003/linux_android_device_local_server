import { describe, expect, it } from 'vitest';
import { extraKeySequences, extraShortcutSequences, modifiedTerminalInput } from './helpers';
describe('terminal key sequences', () => {
	it('maps control shortcuts to PTY control bytes', () => {
		expect(extraShortcutSequences['CTRL+C']).toBe('\x03');
		expect(extraShortcutSequences['CTRL+D']).toBe('\x04');
		expect(extraShortcutSequences['CTRL+Z']).toBe('\x1a');
	});
	it('sends navigation escape sequences', () => {
		expect(extraKeySequences.UP).toBe('\x1b[A');
		expect(extraKeySequences.PGUP).toBe('\x1b[5~');
		expect(modifiedTerminalInput('\x1b[A', true, false)).toBe('\x1b[1;5A');
	});
});
