/**
 * One shared tooltip for every element with `data-tooltip` (and optional `data-shortcut`), and for every
 * `.icon-button` with an `aria-label`.
 *
 * - Mouse: appears after HOVER_DELAY_MS; moving to a neighbour within GLIDE_WINDOW_MS shows it at once and the bubble
 *   glides across instead of blinking out and back.
 * - Keyboard: appears at once on :focus-visible.
 * - Touch: appears on a long press (LONG_PRESS_MS) and hides shortly after; a normal tap is never blocked.
 * - Escape, scrolling and resizing hide it. It is visual only (`aria-hidden`): the element's own label is what
 *   assistive technology reads, so every icon button must still have an aria-label.
 *
 * Several React roots (the app, the tool panel) share the document, so the listeners are installed once and
 * reference-counted.
 */
export const HOVER_DELAY_MS = 450;
export const GLIDE_WINDOW_MS = 600;
export const LONG_PRESS_MS = 500;
export const TOUCH_HIDE_MS = 1400;
const GAP = 8;
const MARGIN = 8;

let installs = 0;
let teardown: (() => void) | null = null;

/** Explicit `data-tooltip`, or any labelled icon-only button. `data-tooltip=""` opts an element out. */
export const TOOLTIP_SELECTOR = '[data-tooltip], .icon-button[aria-label]';

const label_of = (el: HTMLElement): string => el.dataset.tooltip ?? el.getAttribute('aria-label') ?? '';

const target_of = (node: EventTarget | null): HTMLElement | null => {
	const el = node instanceof Element ? (node.closest(TOOLTIP_SELECTOR) as HTMLElement | null) : null;
	return el && label_of(el) ? el : null;
};

const create = () => {
	const bubble = document.createElement('div');
	bubble.className = 'tooltip-bubble';
	bubble.setAttribute('aria-hidden', 'true');
	bubble.dataset.open = 'false';
	const text = document.createElement('span');
	const kbd = document.createElement('kbd');
	bubble.append(text, kbd);
	document.body.append(bubble);

	let current: HTMLElement | null = null;
	let show_timer = 0;
	let hide_timer = 0;
	let last_hidden = Number.NEGATIVE_INFINITY;

	const place = (el: HTMLElement) => {
		const label = label_of(el);
		const shortcut = el.dataset.shortcut ?? '';
		text.textContent = label;
		kbd.textContent = shortcut;
		kbd.hidden = !shortcut;
		const anchor = el.getBoundingClientRect();
		const box = bubble.getBoundingClientRect();
		const width = window.innerWidth;
		let top = anchor.top - box.height - GAP;
		let side = 'top';
		if (top < MARGIN) {
			top = anchor.bottom + GAP;
			side = 'bottom';
		}
		const left = Math.min(Math.max(MARGIN, anchor.left + anchor.width / 2 - box.width / 2), Math.max(MARGIN, width - box.width - MARGIN));
		bubble.dataset.side = side;
		bubble.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
	};

	const show = (el: HTMLElement) => {
		window.clearTimeout(hide_timer);
		window.clearTimeout(show_timer);
		if (!el.isConnected || !label_of(el)) return;
		const gliding = bubble.dataset.open === 'true';
		bubble.dataset.glide = gliding ? 'true' : 'false';
		current = el;
		place(el);
		bubble.dataset.open = 'true';
	};
	const hide = () => {
		window.clearTimeout(show_timer);
		if (bubble.dataset.open === 'true') last_hidden = performance.now();
		bubble.dataset.open = 'false';
		current = null;
	};
	const schedule_hide = (delay: number) => {
		window.clearTimeout(hide_timer);
		hide_timer = window.setTimeout(hide, delay);
	};

	const on_over = (event: PointerEvent) => {
		if (event.pointerType === 'touch') return;
		const el = target_of(event.target);
		if (!el || el === current) {
			if (el) window.clearTimeout(hide_timer);
			return;
		}
		const recent = bubble.dataset.open === 'true' || performance.now() - last_hidden < GLIDE_WINDOW_MS;
		window.clearTimeout(show_timer);
		if (recent) show(el);
		else show_timer = window.setTimeout(() => show(el), HOVER_DELAY_MS);
	};
	const on_out = (event: PointerEvent) => {
		const el = target_of(event.target);
		if (!el) return;
		if (el.contains(event.relatedTarget as Node | null)) return;
		window.clearTimeout(show_timer);
		if (el === current) schedule_hide(80);
	};
	const on_focus = (event: FocusEvent) => {
		const el = target_of(event.target);
		if (el && el.matches(':focus-visible')) show(el);
	};
	const on_blur = (event: FocusEvent) => {
		if (target_of(event.target) === current) hide();
	};
	let press_timer = 0;
	const on_down = (event: PointerEvent) => {
		if (event.pointerType !== 'touch') {
			hide();
			return;
		}
		const el = target_of(event.target);
		window.clearTimeout(press_timer);
		if (!el) return;
		press_timer = window.setTimeout(() => {
			show(el);
			schedule_hide(TOUCH_HIDE_MS);
		}, LONG_PRESS_MS);
	};
	const cancel_press = () => window.clearTimeout(press_timer);
	const on_key = (event: KeyboardEvent) => {
		if (event.key === 'Escape') hide();
	};

	const options = { passive: true, capture: true } as const;
	document.addEventListener('pointerover', on_over, options);
	document.addEventListener('pointerout', on_out, options);
	document.addEventListener('focusin', on_focus, true);
	document.addEventListener('focusout', on_blur, true);
	document.addEventListener('pointerdown', on_down, options);
	document.addEventListener('pointerup', cancel_press, options);
	document.addEventListener('pointercancel', cancel_press, options);
	document.addEventListener('keydown', on_key, true);
	window.addEventListener('scroll', hide, options);
	window.addEventListener('resize', hide, options);

	return () => {
		window.clearTimeout(show_timer);
		window.clearTimeout(hide_timer);
		window.clearTimeout(press_timer);
		document.removeEventListener('pointerover', on_over, options);
		document.removeEventListener('pointerout', on_out, options);
		document.removeEventListener('focusin', on_focus, true);
		document.removeEventListener('focusout', on_blur, true);
		document.removeEventListener('pointerdown', on_down, options);
		document.removeEventListener('pointerup', cancel_press, options);
		document.removeEventListener('pointercancel', cancel_press, options);
		document.removeEventListener('keydown', on_key, true);
		window.removeEventListener('scroll', hide, options);
		window.removeEventListener('resize', hide, options);
		bubble.remove();
	};
};

export const install_tooltips = (): (() => void) => {
	installs += 1;
	if (installs === 1) teardown = create();
	let released = false;
	return () => {
		if (released) return;
		released = true;
		installs -= 1;
		if (installs === 0 && teardown) {
			teardown();
			teardown = null;
		}
	};
};
