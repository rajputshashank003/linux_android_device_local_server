import { describe, expect, it } from 'vitest';
import { TOOLS, findTool, isSafePanelPath, isToolPage } from './tools';
import { ownsShortcut, TOOL_PANEL_ATTR } from './embedded';

const tool = (id: string) => findTool(id)!;

describe('tool registry', () => {
	it('has unique ids and in-app hrefs', () => {
		expect(new Set(TOOLS.map((entry) => entry.id)).size).toBe(TOOLS.length);
		for (const entry of TOOLS) expect(isSafePanelPath(entry.href)).toBe(true);
		expect(findTool('nope')).toBeUndefined();
		expect(findTool(null)).toBeUndefined();
	});

	it('recognises the page a tool already is', () => {
		expect(isToolPage(tool('files'), '/admin', '')).toBe(true);
		expect(isToolPage(tool('files'), '/admin/login', '?section=files')).toBe(true);
		expect(isToolPage(tool('files'), '/admin', '?section=clipboard')).toBe(false);
		expect(isToolPage(tool('clipboard'), '/admin', '?section=clipboard')).toBe(true);
		expect(isToolPage(tool('clipboard'), '/agentic', '?section=clipboard')).toBe(false);
		expect(isToolPage(tool('terminal'), '/dev', '')).toBe(true);
		expect(isToolPage(tool('agentic'), '/agentic', '')).toBe(true);
		expect(isToolPage(tool('hosting'), '/host/new', '')).toBe(true);
		expect(isToolPage(tool('hosting'), '/deployed/abc', '')).toBe(true);
		expect(isToolPage(tool('terminal'), '/agentic', '')).toBe(false);
	});

	it('accepts only in-app panel paths', () => {
		expect(isSafePanelPath('/admin?section=logs')).toBe(true);
		expect(isSafePanelPath('//evil.example/x')).toBe(false);
		expect(isSafePanelPath('https://evil.example')).toBe(false);
		expect(isSafePanelPath('/\\evil')).toBe(false);
		expect(isSafePanelPath(42)).toBe(false);
		expect(isSafePanelPath(`/${'a'.repeat(3000)}`)).toBe(false);
	});
});

describe('ownsShortcut', () => {
	it('gives shortcuts to the page unless focus is inside the side panel', () => {
		const panel = document.createElement('section');
		panel.setAttribute(TOOL_PANEL_ATTR, 'files');
		const inside = document.createElement('button');
		panel.append(inside);
		const outside = document.createElement('button');
		document.body.append(panel, outside);
		expect(ownsShortcut(false, outside)).toBe(true);
		expect(ownsShortcut(false, document.body)).toBe(true);
		expect(ownsShortcut(false, inside)).toBe(false);
		expect(ownsShortcut(true, inside)).toBe(true);
		expect(ownsShortcut(true, outside)).toBe(false);
		expect(ownsShortcut(true, null)).toBe(false);
		panel.remove();
		outside.remove();
	});
});
