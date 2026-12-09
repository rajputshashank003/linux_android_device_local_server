import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import useSelection from './useSelection';

describe('useSelection', () => {
	it('toggles, selects all visible, prunes and clears when leaving selection mode', () => {
		const ids = [1, 2, 3];
		const { result } = renderHook(() => useSelection(() => ids));
		act(() => result.current.setSelecting(true));
		act(() => result.current.toggleSelected(2));
		act(() => result.current.toggleSelected(3));
		act(() => result.current.toggleSelected(3));
		expect([...result.current.selected]).toEqual([2]);
		act(() => result.current.selectAll());
		expect([...result.current.selected]).toEqual([1, 2, 3]);
		const before = result.current.selected;
		act(() => result.current.prune([1, 2, 3, 4]));
		expect(result.current.selected).toBe(before);
		act(() => result.current.prune([3]));
		expect([...result.current.selected]).toEqual([3]);
		act(() => result.current.setSelecting(false));
		expect(result.current.selecting).toBe(false);
		expect(result.current.selected.size).toBe(0);
	});
});
