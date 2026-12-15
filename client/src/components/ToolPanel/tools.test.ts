import { describe, expect, it } from 'vitest';
import { TOOLS, findTool, isSafePanelPath, isToolPage, toolsPanelPath } from './tools';
import { ownsShortcut, TOOL_PANEL_ATTR } from './embedded';

const tool = (id: string) => findTool(id)!;

describe('tool registry', () => {
	it('has unique ids and in-app hrefs', () => {
		expect(new Set(TOOLS.map((entry) => entry.id)).size).toBe(TOOLS.length);
		for (const entry of TOOLS) expect(isSafePanelPath(entry.href)).toBe(true);
		expect(findTool('nope')).toBeUndefined();
		expect(findTool(null)).toBeUndefined();
	});

	it('recognises the page a tool already is; Tools always opens beside the page', () => {
		expect(isToolPage(tool('tools'), '/admin')).toBe(false);
		expect(isToolPage(tool('terminal'), '/dev')).toBe(true);
		expect(isToolPage(tool('agentic'), '/agentic')).toBe(true);
		expect(isToolPage(tool('hosting'), '/host/new')).toBe(true);
		expect(isToolPage(tool('hosting'), '/deployed/abc')).toBe(true);
		expect(isToolPage(tool('terminal'), '/agentic')).toBe(false);
	});

	it('opens Tools on a different section than the page', () => {
		expect(toolsPanelPath('/agentic', '', null)).toBe('/admin?section=clipboard');
		expect(toolsPanelPath('/admin', '', null)).toBe('/admin?section=clipboard');
		expect(toolsPanelPath('/admin', '?section=clipboard', null)).toBe('/admin');
		expect(toolsPanelPath('/dev', '', '/admin?section=logs')).toBe('/admin?section=logs');
		expect(toolsPanelPath('/admin', '?section=logs', '/admin?section=logs')).toBe('/admin?section=clipboard');
		expect(toolsPanelPath('/dev', '', '//evil.example')).toBe('/admin?section=clipboard');
		expect(toolsPanelPath('/dev', '', '/agentic')).toBe('/admin?section=clipboard');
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
		panel.setAttribute(TOOL_PANEL_ATTR, 'tools');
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
