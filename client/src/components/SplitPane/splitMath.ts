/** Pure geometry for `SplitPane`: ratios are the first pane's share (0–1) of the space left after the separator. */

export type SplitOrientation = 'horizontal' | 'vertical';
export type RatioBounds = { min: number; max: number };

const clamp01 = (value: number): number => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);

/** Accepts a stored ratio only when it is a finite number in [0, 1]; anything else falls back. */
export const parseStoredRatio = (raw: string | null | undefined, fallback: number): number => {
	if (raw === null || raw === undefined || raw.trim() === '') return fallback;
	const value = Number(raw);
	return Number.isFinite(value) && value >= 0 && value <= 1 ? value : fallback;
};

/** The ratio range that keeps both panes at least their minimum size. Too small for both: centre only. */
export const ratioBounds = (total: number, minFirst: number, minSecond: number): RatioBounds => {
	if (!(total > 0)) return { min: 0, max: 1 };
	const min = clamp01(minFirst / total);
	const max = clamp01(1 - minSecond / total);
	return min > max ? { min: 0.5, max: 0.5 } : { min, max };
};

export const clampRatio = (ratio: number, bounds: RatioBounds): number => Math.min(bounds.max, Math.max(bounds.min, clamp01(ratio)));

/** Whole pixels, so pane edges (and xterm cells) never land on sub-pixel boundaries. */
export const firstPanePixels = (ratio: number, total: number): number => Math.max(0, Math.round(ratio * Math.max(0, total)));

/** Converts a pointer coordinate into a requested (unclamped, 0–1) ratio; the separator's centre follows the pointer. */
export const ratioFromPointer = (pointer: number, start: number, total: number, separator: number): number =>
	total > 0 ? clamp01((pointer - start - separator / 2) / total) : 0.5;

/**
 * WAI-ARIA window splitter keys. Arrows step (×5 with Shift), Home/End jump to the bounds, Enter collapses the
 * first pane to its minimum and restores the previous ratio. Returns null for keys the splitter does not handle.
 */
export const keyboardRatio = (
	key: string,
	options: { current: number; bounds: RatioBounds; orientation: SplitOrientation; step: number; shift?: boolean; restore: number },
): number | null => {
	const { current, bounds, orientation, step, shift, restore } = options;
	const delta = step * (shift ? 5 : 1);
	const decrease = orientation === 'horizontal' ? 'ArrowLeft' : 'ArrowUp';
	const increase = orientation === 'horizontal' ? 'ArrowRight' : 'ArrowDown';
	if (key === decrease) return clampRatio(current - delta, bounds);
	if (key === increase) return clampRatio(current + delta, bounds);
	if (key === 'Home') return bounds.min;
	if (key === 'End') return bounds.max;
	if (key === 'Enter') return current > bounds.min + 0.001 ? bounds.min : clampRatio(restore, bounds);
	return null;
};

export const toPercent = (ratio: number): number => Math.round(ratio * 100);
