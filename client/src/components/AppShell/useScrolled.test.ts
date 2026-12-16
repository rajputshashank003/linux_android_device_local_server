import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import useScrolled from './useScrolled';

const scroll_to = (y: number) => {
	Object.defineProperty(window, 'scrollY', { configurable: true, value: y });
	window.dispatchEvent(new Event('scroll'));
};

describe('useScrolled', () => {
	afterEach(() => {
		scroll_to(0);
		vi.restoreAllMocks();
	});

	it('is false at the top and true once the page scrolls past the threshold', () => {
		vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
			cb(0);
			return 1;
		});
		const { result } = renderHook(() => useScrolled(4));
		expect(result.current).toBe(false);
		act(() => scroll_to(3));
		expect(result.current).toBe(false);
		act(() => scroll_to(40));
		expect(result.current).toBe(true);
		act(() => scroll_to(0));
		expect(result.current).toBe(false);
	});

	it('stops listening after unmount', () => {
		const remove = vi.spyOn(window, 'removeEventListener');
		const { unmount } = renderHook(() => useScrolled());
		unmount();
		expect(remove).toHaveBeenCalledWith('scroll', expect.any(Function));
	});
});
