import { describe, expect, it, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import useToolPanel, { TOOL_PANEL_KEY, readToolPanel } from './useToolPanel';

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
		act(() => result.current.open('clipboard'));
		expect(result.current.path).toBe('/admin?section=clipboard');
		act(() => result.current.setPath('/admin?section=logs'));
		act(() => result.current.swap());
		expect(saved()).toEqual({ tool: 'clipboard', side: 'start', path: '/admin?section=logs' });
		act(() => result.current.open('clipboard')); // same tool keeps its location
		expect(result.current.path).toBe('/admin?section=logs');
		act(() => result.current.open('terminal')); // switching replaces it
		expect(result.current.path).toBe('/dev');
		act(() => result.current.setPath('https://elsewhere.example'));
		expect(result.current.path).toBe('/dev');
		act(() => result.current.close());
		expect(saved()).toEqual({ tool: null, side: 'start', path: '' });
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
		window.localStorage.setItem(TOOL_PANEL_KEY, JSON.stringify({ tool: 'files', side: 'sideways', path: '//evil.example' }));
		expect(readToolPanel()).toEqual({ tool: 'files', side: 'end', path: '/admin' });
		window.localStorage.setItem(TOOL_PANEL_KEY, '{broken');
		expect(readToolPanel().tool).toBeNull();
	});
});
