import { useCallback, useEffect, useState, type RefObject } from 'react';
import toast from 'react-hot-toast';

export type FullscreenApi = { active: boolean; supported: boolean; toggle: () => Promise<void> };

/**
 * Fullscreen for one terminal pane; the state follows `fullscreenchange`, so Esc never leaves a stale label.
 * The toggle only ever exits its own element: with two panes, one pane's button must not end the other's fullscreen.
 */
const useFullscreen = (rootRef: RefObject<HTMLElement | null>): FullscreenApi => {
	const [active, setActive] = useState(false);
	const supported = typeof document !== 'undefined' && Boolean(document.fullscreenEnabled);

	useEffect(() => {
		const sync = () => setActive(Boolean(document.fullscreenElement) && document.fullscreenElement === rootRef.current);
		document.addEventListener('fullscreenchange', sync);
		return () => document.removeEventListener('fullscreenchange', sync);
	}, [rootRef]);

	const toggle = useCallback(async () => {
		try {
			if (document.fullscreenElement && document.fullscreenElement === rootRef.current) await document.exitFullscreen();
			else await rootRef.current?.requestFullscreen();
		} catch {
			toast.error('Fullscreen is not available in this browser.');
		}
	}, [rootRef]);

	return { active, supported, toggle };
};

export default useFullscreen;
