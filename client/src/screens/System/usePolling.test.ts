import { createElement, type ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import { ActiveContext } from '../../context/ActiveContext';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { report_success, report_unreachable, reset_connection_state } from '../../utils/connection_state';
import usePolling from './usePolling';

describe('usePolling', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => {
		vi.useRealTimers();
		reset_connection_state();
	});

	it('ticks every interval while enabled and stops when disabled or unmounted', () => {
		const tick = vi.fn();
		const { rerender, unmount } = renderHook(({ enabled }) => usePolling(tick, 1000, enabled), { initialProps: { enabled: true } });
		vi.advanceTimersByTime(3000);
		expect(tick).toHaveBeenCalledTimes(3);
		rerender({ enabled: false });
		vi.advanceTimersByTime(3000);
		expect(tick).toHaveBeenCalledTimes(3);
		rerender({ enabled: true });
		vi.advanceTimersByTime(1000);
		expect(tick).toHaveBeenCalledTimes(4);
		unmount();
		vi.advanceTimersByTime(5000);
		expect(tick).toHaveBeenCalledTimes(4);
	});

	it('does not poll while its screen is hidden, and ticks at once when shown again', () => {
		const tick = vi.fn();
		let active = false;
		const wrapper = ({ children }: { children: ReactNode }) => createElement(ActiveContext.Provider, { value: active }, children);
		const { rerender } = renderHook(() => usePolling(tick, 1000, true), { wrapper });
		vi.advanceTimersByTime(5000);
		expect(tick).not.toHaveBeenCalled();
		active = true;
		rerender();
		expect(tick).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(1000);
		expect(tick).toHaveBeenCalledTimes(2);
	});

	it('regression: backs off while the server is unreachable and ticks at once when it recovers', () => {
		vi.spyOn(Math, 'random').mockReturnValue(0.5);
		const tick = vi.fn(() => report_unreachable());
		renderHook(() => usePolling(tick, 1000, true));
		vi.advanceTimersByTime(1000); // first failure: next delay 2 s
		expect(tick).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(1999);
		expect(tick).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(1); // second failure: next delay 4 s
		expect(tick).toHaveBeenCalledTimes(2);
		vi.advanceTimersByTime(3000);
		expect(tick).toHaveBeenCalledTimes(2);
		tick.mockImplementation(() => report_success());
		report_success(); // another request reached the server: everyone polls now
		expect(tick).toHaveBeenCalledTimes(3);
		vi.advanceTimersByTime(1000);
		expect(tick).toHaveBeenCalledTimes(4);
	});

	it('pauses in hidden tabs and ticks immediately when visible again', () => {
		const tick = vi.fn();
		const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
		renderHook(() => usePolling(tick, 1000, true));
		visibility.mockReturnValue('hidden');
		document.dispatchEvent(new Event('visibilitychange'));
		vi.advanceTimersByTime(5000);
		expect(tick).not.toHaveBeenCalled();
		visibility.mockReturnValue('visible');
		document.dispatchEvent(new Event('visibilitychange'));
		expect(tick).toHaveBeenCalledTimes(1);
	});
});
