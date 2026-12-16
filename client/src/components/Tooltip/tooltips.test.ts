import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOVER_DELAY_MS, LONG_PRESS_MS, install_tooltips } from './tooltips';

const bubble = () => document.querySelector('.tooltip-bubble') as HTMLElement | null;
const pointer = (type: string, target: Element, pointerType = 'mouse', related: Element | null = null) => {
	const event = new Event(type, { bubbles: true }) as Event & { pointerType: string; relatedTarget: Element | null };
	Object.defineProperty(event, 'pointerType', { value: pointerType });
	Object.defineProperty(event, 'relatedTarget', { value: related });
	target.dispatchEvent(event);
};

describe('shared tooltip', () => {
	let release: () => void;
	let first: HTMLButtonElement;
	let second: HTMLButtonElement;

	beforeEach(() => {
		vi.useFakeTimers();
		document.body.innerHTML = `<button data-tooltip="Copy" data-shortcut="⌘C" aria-label="Copy">a</button><button data-tooltip="Paste" aria-label="Paste">b</button><span>plain</span>`;
		[first, second] = Array.from(document.querySelectorAll('button'));
		release = install_tooltips();
	});
	afterEach(() => {
		release();
		vi.useRealTimers();
		document.body.innerHTML = '';
	});

	it('shows after the hover delay with label and shortcut', () => {
		pointer('pointerover', first);
		expect(bubble()?.dataset.open).toBe('false');
		vi.advanceTimersByTime(HOVER_DELAY_MS);
		expect(bubble()?.dataset.open).toBe('true');
		expect(bubble()?.textContent).toContain('Copy');
		expect(bubble()?.querySelector('kbd')?.textContent).toBe('⌘C');
		expect(bubble()?.getAttribute('aria-hidden')).toBe('true');
	});

	it('glides to a neighbour at once instead of waiting again', () => {
		pointer('pointerover', first);
		vi.advanceTimersByTime(HOVER_DELAY_MS);
		pointer('pointerover', second);
		expect(bubble()?.dataset.open).toBe('true');
		expect(bubble()?.dataset.glide).toBe('true');
		expect(bubble()?.textContent).toContain('Paste');
		expect(bubble()?.querySelector('kbd')?.hidden).toBe(true);
	});

	it('hides on leave and on Escape', () => {
		pointer('pointerover', first);
		vi.advanceTimersByTime(HOVER_DELAY_MS);
		pointer('pointerout', first, 'mouse', document.querySelector('span'));
		vi.advanceTimersByTime(100);
		expect(bubble()?.dataset.open).toBe('false');
		pointer('pointerover', second);
		vi.advanceTimersByTime(HOVER_DELAY_MS);
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		expect(bubble()?.dataset.open).toBe('false');
	});

	it('ignores touch hover but shows on a long press without blocking taps', () => {
		pointer('pointerover', first, 'touch');
		vi.advanceTimersByTime(HOVER_DELAY_MS);
		expect(bubble()?.dataset.open).toBe('false');
		const tap = vi.fn();
		first.addEventListener('click', tap);
		pointer('pointerdown', first, 'touch');
		pointer('pointerup', first, 'touch');
		first.click();
		vi.advanceTimersByTime(LONG_PRESS_MS);
		expect(tap).toHaveBeenCalledTimes(1);
		expect(bubble()?.dataset.open).toBe('false');
		pointer('pointerdown', first, 'touch');
		vi.advanceTimersByTime(LONG_PRESS_MS);
		expect(bubble()?.dataset.open).toBe('true');
	});

	it('uses the label of icon buttons and skips opted-out elements', () => {
		document.body.insertAdjacentHTML(
			'beforeend',
			`<button class="icon-button" aria-label="Refresh">r</button><button class="icon-button" aria-label="Hidden" data-tooltip="">h</button>`,
		);
		const [refresh, hidden] = Array.from(document.querySelectorAll('.icon-button'));
		pointer('pointerover', refresh);
		vi.advanceTimersByTime(HOVER_DELAY_MS);
		expect(bubble()?.textContent).toContain('Refresh');
		pointer('pointerout', refresh, 'mouse', document.querySelector('span'));
		vi.advanceTimersByTime(700);
		pointer('pointerover', hidden);
		vi.advanceTimersByTime(HOVER_DELAY_MS);
		expect(bubble()?.dataset.open).toBe('false');
	});

	it('is shared between roots and removed with the last one', () => {
		const other = install_tooltips();
		expect(document.querySelectorAll('.tooltip-bubble')).toHaveLength(1);
		other();
		other();
		expect(bubble()).not.toBeNull();
		release();
		expect(bubble()).toBeNull();
		release = install_tooltips();
	});
});
