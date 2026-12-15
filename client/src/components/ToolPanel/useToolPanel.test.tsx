import { describe, expect, it, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import useToolPanel, { TOOLS_LAST_KEY, TOOL_PANEL_KEY, readToolPanel } from './useToolPanel';

const saved = () => JSON.parse(window.localStorage.getItem(TOOL_PANEL_KEY) ?? 'null');

describe('useToolPanel', () => {
	beforeEach(() => window.localStorage.clear());

	it('starts closed on the right', () => {
		const { result } = renderHook(() => useToolPanel());
		expect(result.current.tool).toBeNull();
		expect(result.current.side).toBe('end');
	});

	it('opens, swaps, follows the in-panel location and closes, persisting each step', () => {
		const { result } = renderHook(() => useToolPanel());
		act(() => result.current.open('tools'));
		expect(result.current.path).toBe('/admin?section=clipboard');
		act(() => result.current.setPath('/admin?section=logs'));
		act(() => result.current.swap());
		expect(saved()).toEqual({ tool: 'tools', side: 'start', path: '/admin?section=logs' });
		expect(window.localStorage.getItem(TOOLS_LAST_KEY)).toBe('/admin?section=logs');
		act(() => result.current.open('tools')); // same tool keeps its location
		expect(result.current.path).toBe('/admin?section=logs');
		act(() => result.current.open('terminal')); // switching replaces it
		expect(result.current.path).toBe('/dev');
		act(() => result.current.setPath('https://elsewhere.example'));
		expect(result.current.path).toBe('/dev');
		act(() => result.current.close());
		expect(saved()).toEqual({ tool: null, side: 'start', path: '' });
	});

	it('moves panels saved by earlier versions into Tools, keeping their section', () => {
		window.localStorage.setItem(TOOL_PANEL_KEY, JSON.stringify({ tool: 'clipboard', side: 'start', path: '/admin?section=clipboard' }));
		expect(readToolPanel()).toEqual({ tool: 'tools', side: 'start', path: '/admin?section=clipboard' });
		window.localStorage.setItem(TOOL_PANEL_KEY, JSON.stringify({ tool: 'health', side: 'end', path: 42 }));
		expect(readToolPanel()).toEqual({ tool: 'tools', side: 'end', path: '/admin?section=health' });
		window.localStorage.setItem(TOOL_PANEL_KEY, JSON.stringify({ tool: 'files' }));
		expect(readToolPanel()).toEqual({ tool: 'tools', side: 'end', path: '/admin' });
	});

	it('opens at a given path', () => {
		const { result } = renderHook(() => useToolPanel());
		act(() => result.current.open('tools', '/admin?section=logs'));
		expect(result.current.path).toBe('/admin?section=logs');
	});

	it('survives a remount (the primary nav reloads the page)', () => {
		const first = renderHook(() => useToolPanel());
		act(() => first.result.current.open('agentic'));
		first.unmount();
		const { result } = renderHook(() => useToolPanel());
		expect(result.current.tool).toBe('agentic');
		expect(result.current.path).toBe('/agentic');
	});

	it('drops unknown tools and unsafe paths from storage', () => {
		window.localStorage.setItem(TOOL_PANEL_KEY, JSON.stringify({ tool: 'rm-rf', side: 'start', path: '/x' }));
		expect(readToolPanel()).toEqual({ tool: null, side: 'start', path: '' });
		window.localStorage.setItem(TOOL_PANEL_KEY, JSON.stringify({ tool: 'terminal', side: 'sideways', path: '//evil.example' }));
		expect(readToolPanel()).toEqual({ tool: 'terminal', side: 'end', path: '/dev' });
		window.localStorage.setItem(TOOL_PANEL_KEY, '{broken');
		expect(readToolPanel().tool).toBeNull();
	});
});
