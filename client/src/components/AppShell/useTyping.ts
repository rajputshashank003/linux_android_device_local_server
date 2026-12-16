import { useEffect, useState } from 'react';

const TEXT_INPUT =
	'input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=range]), textarea, select, [contenteditable=""], [contenteditable="true"], .xterm-helper-textarea';

/** The on-screen keyboard takes at least this much height; smaller changes are toolbars or suggestion strips. */
export const KEYBOARD_MIN_PX = 120;

/**
 * True while the on-screen keyboard is up: a text field has focus on a touch device AND the visible height has
 * dropped by at least KEYBOARD_MIN_PX. Focus alone is not enough: the terminal keeps its input focused all the time,
 * and a desktop (or a phone with the keyboard dismissed) has no keyboard covering the tab bar.
 */
export const useTyping = (enabled: boolean): boolean => {
	const [typing, setTyping] = useState(false);
	useEffect(() => {
		if (!enabled) {
			setTyping(false);
			return undefined;
		}
		const viewport = window.visualViewport;
		let tallest = 0;
		let width = window.innerWidth;
		const update = () => {
			// The tallest height seen at this width is the screen without a keyboard (rotation resets it).
			if (window.innerWidth !== width) {
				width = window.innerWidth;
				tallest = 0;
			}
			const visible = viewport?.height ?? window.innerHeight;
			tallest = Math.max(tallest, window.innerHeight, visible);
			const active = document.activeElement;
			const focused = active instanceof Element && active.matches(TEXT_INPUT);
			const touch = navigator.maxTouchPoints > 0;
			setTyping(focused && touch && tallest - visible >= KEYBOARD_MIN_PX);
		};
		document.addEventListener('focusin', update);
		document.addEventListener('focusout', update);
		window.addEventListener('resize', update);
		viewport?.addEventListener('resize', update);
		update();
		return () => {
			document.removeEventListener('focusin', update);
			document.removeEventListener('focusout', update);
			window.removeEventListener('resize', update);
			viewport?.removeEventListener('resize', update);
		};
	}, [enabled]);
	return typing;
};
