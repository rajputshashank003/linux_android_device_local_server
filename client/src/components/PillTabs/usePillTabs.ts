import { useCallback, useEffect, useRef } from 'react';

import { is_lite } from '../../utils/lite_mode';

/** Lite mode or reduced motion: jump instead of animating the scroll. */
const calm = (): boolean => is_lite() || (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);

const ACTIVE = '[aria-current="page"], [aria-selected="true"]';

/**
 * Upgrades a `.pill-tabs` list: a highlight that slides to the active tab, fade edges while the list can scroll
 * sideways, and the active tab kept in view. Pass the active key so the hook re-measures when it changes.
 * Returns a ref callback for the list element.
 */
export const usePillTabs = (active_key: string | undefined): ((node: HTMLElement | null) => void) => {
	const node_ref = useRef<HTMLElement | null>(null);
	const cleanup_ref = useRef<(() => void) | null>(null);

	const measure = useCallback((first: boolean) => {
		const list = node_ref.current;
		if (!list) return;
		const active = list.querySelector<HTMLElement>(ACTIVE);
		if (!active) {
			list.removeAttribute('data-indicator');
			return;
		}
		list.style.setProperty('--pill-x', `${active.offsetLeft}px`);
		list.style.setProperty('--pill-w', `${active.offsetWidth}px`);
		list.style.setProperty('--pill-h', `${active.offsetHeight}px`);
		list.style.setProperty('--pill-y', `${active.offsetTop}px`);
		// No slide on first paint: the highlight starts where it belongs.
		list.dataset.indicator = first ? 'still' : 'on';
		const left = active.offsetLeft - list.scrollLeft;
		const right = left + active.offsetWidth;
		if (left < 0 || right > list.clientWidth) {
			list.scrollTo({
				left: active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2,
				behavior: first || calm() ? 'auto' : 'smooth',
			});
		}
	}, []);

	const edges = useCallback(() => {
		const list = node_ref.current;
		if (!list) return;
		list.dataset.fadeStart = list.scrollLeft > 2 ? 'true' : 'false';
		list.dataset.fadeEnd = list.scrollLeft + list.clientWidth < list.scrollWidth - 2 ? 'true' : 'false';
	}, []);

	const ref = useCallback(
		(node: HTMLElement | null) => {
			cleanup_ref.current?.();
			cleanup_ref.current = null;
			node_ref.current = node;
			if (!node) return;
			measure(true);
			edges();
			const observer =
				typeof ResizeObserver === 'function'
					? new ResizeObserver(() => {
							measure(true);
							edges();
						})
					: null;
			observer?.observe(node);
			node.addEventListener('scroll', edges, { passive: true });
			cleanup_ref.current = () => {
				observer?.disconnect();
				node.removeEventListener('scroll', edges);
			};
		},
		[edges, measure],
	);

	useEffect(() => {
		measure(false);
		edges();
	}, [active_key, edges, measure]);

	useEffect(() => () => cleanup_ref.current?.(), []);

	return ref;
};
