import type { ReactNode } from 'react';
import type { SplitController } from './useSplitDrag';
import './SplitPane.css';

type SplitPaneProps = {
	split: SplitController;
	children: ReactNode;
	pane: ReactNode;
	paneId: string;
	label: string;

	className?: string;
	/** Narrow screens: the pane becomes a full-screen sheet and the divider is not rendered. */
	overlay?: boolean;
};

/**
 * Two-pane split with a draggable WAI-ARIA window splitter (see useSplitDrag). The primary content is
 * always the first child so opening, closing or swapping the pane never remounts it; the pane side is a
 * CSS `flex-direction` flip. `pane` null renders only the primary content.
 */
export default function SplitPane({ split, children, pane, paneId, label, className, overlay = false }: SplitPaneProps): React.JSX.Element {
	const open = pane !== null && pane !== undefined && pane !== false;
	const style = { '--split-size': `${split.size}px`, '--split-primary-min': `${split.minPrimary}px` } as React.CSSProperties;
	return (
		<div
			ref={split.rootRef}
			className={className ? `split ${className}` : 'split'}
			data-side={split.side}
			data-open={open || undefined}
			data-overlay={(open && overlay) || undefined}
			data-collapsed={(open && !overlay && split.collapsed) || undefined}
			style={style}>
			<div className='split-primary'>{children}</div>
			{open && !overlay && (
				<div
					{...split.dividerProps}
					className='split-divider'
					role='separator'
					tabIndex={0}
					aria-label={label}
					aria-controls={paneId}
					aria-orientation='vertical'
					aria-valuemin={0}
					aria-valuemax={split.maxSize}
					aria-valuenow={split.collapsed ? 0 : split.size}
					aria-valuetext={split.collapsed ? 'Collapsed' : `${split.size} pixels`}>
					<span className='split-grip' aria-hidden='true' />
				</div>
			)}
			{open && (
				<div id={paneId} className='split-pane'>
					<div className='split-pane-inner'>{pane}</div>
				</div>
			)}
			{open && !overlay && <div className='split-overlay' aria-hidden='true' />}
		</div>
	);
}
