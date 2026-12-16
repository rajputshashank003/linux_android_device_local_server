import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useTyping } from './useTyping';

const set_height = (h: number) => {
	Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
	window.dispatchEvent(new Event('resize'));
};
const set_touch = (points: number) => Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: points });

describe('useTyping', () => {
	let field: HTMLInputElement;
	beforeEach(() => {
		set_touch(5);
		Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
		field = document.createElement('input');
		document.body.append(field);
	});
	afterEach(() => {
		field.remove();
		set_touch(0);
		Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
	});

	it('is true only while a field has focus and the keyboard shrinks the screen', () => {
		const { result } = renderHook(() => useTyping(true));
		act(() => field.focus());
		expect(result.current).toBe(false); // focused, keyboard not up yet
		act(() => set_height(450));
		expect(result.current).toBe(true);
		act(() => set_height(800)); // keyboard dismissed, field still focused (the terminal case)
		expect(result.current).toBe(false);
	});

	it('ignores small height changes such as a suggestion strip', () => {
		const { result } = renderHook(() => useTyping(true));
		act(() => field.focus());
		act(() => set_height(740));
		expect(result.current).toBe(false);
	});

	it('never hides on a device without touch', () => {
		set_touch(0);
		const { result } = renderHook(() => useTyping(true));
		act(() => field.focus());
		act(() => set_height(400));
		expect(result.current).toBe(false);
	});

	it('is false when blurred or disabled', () => {
		const { result, rerender } = renderHook(({ on }) => useTyping(on), { initialProps: { on: true } });
		act(() => field.focus());
		act(() => set_height(450));
		expect(result.current).toBe(true);
		act(() => field.blur());
		expect(result.current).toBe(false);
		rerender({ on: false });
		expect(result.current).toBe(false);
	});
});
