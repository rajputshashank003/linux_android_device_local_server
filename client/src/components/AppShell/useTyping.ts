import { useEffect, useState } from 'react';

const TEXT_INPUT =
	'input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=range]), textarea, select, [contenteditable=""], [contenteditable="true"], .xterm-helper-textarea';

/** True while a text field has focus: on phones the on-screen keyboard is up, so the bottom tab bar steps aside. */
export const useTyping = (enabled: boolean): boolean => {
	const [typing, setTyping] = useState(false);
	useEffect(() => {
		if (!enabled) {
			setTyping(false);
			return undefined;
		}
		const update = () => {
			const active = document.activeElement;
			setTyping(Boolean(active instanceof Element && active.matches(TEXT_INPUT)));
		};
		document.addEventListener('focusin', update);
		document.addEventListener('focusout', update);
		update();
		return () => {
			document.removeEventListener('focusin', update);
			document.removeEventListener('focusout', update);
		};
	}, [enabled]);
	return typing;
};
