import { useEffect, useState } from 'react';

/** True once the window has scrolled more than `threshold` px (the header then shows its edge). */
export default function useScrolled(threshold = 4): boolean {
	const [scrolled, setScrolled] = useState(false);
	useEffect(() => {
		let pending = false;
		let frame = 0;
		const update = () => {
			pending = false;
			setScrolled(window.scrollY > threshold);
		};
		// One state check per frame, however many scroll events arrive.
		const on_scroll = () => {
			if (pending) return;
			pending = true;
			frame = window.requestAnimationFrame(update);
		};
		update();
		window.addEventListener('scroll', on_scroll, { passive: true });
		return () => {
			window.removeEventListener('scroll', on_scroll);
			if (pending) window.cancelAnimationFrame(frame);
		};
	}, [threshold]);
	return scrolled;
}
