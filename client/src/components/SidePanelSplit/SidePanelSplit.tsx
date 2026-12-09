import type { ReactNode } from 'react';
import type { SidePanelController } from './useSidePanelDrag';
import './SidePanelSplit.css';

type SidePanelSplitProps = {
	split: SidePanelController;
	children: ReactNode;
	pane: ReactNode;
	paneId: string;
	label: string;

	className?: string;
	/** Narrow screens: the pane becomes a full-screen sheet and the divider is not rendered. */
	overlay?: boolean;
};

/**
 * Two-pane split with a draggable WAI-ARIA window splitter (see useSidePanelDrag). The primary content is
 * always the first child so opening, closing or swapping the pane never remounts it; the pane side is a
 * CSS `flex-direction` flip. `pane` null renders only the primary content.
 */
export default function SidePanelSplit({
	split,
	children,
	pane,
	paneId,
	label,
	className,
	overlay = false,
}: SidePanelSplitProps): React.JSX.Element {
	const open = pane !== null && pane !== undefined && pane !== false;
	const style = { '--side-split-size': `${split.size}px`, '--side-split-primary-min': `${split.minPrimary}px` } as React.CSSProperties;
	return (
		<div
			ref={split.rootRef}
			className={className ? `side-split ${className}` : 'side-split'}
			data-side={split.side}
			data-open={open || undefined}
			data-overlay={(open && overlay) || undefined}
			data-collapsed={(open && !overlay && split.collapsed) || undefined}
			style={style}>
			<div className='side-split-primary'>{children}</div>
			{open && !overlay && (
				<div
					{...split.dividerProps}
					className='side-split-divider'
					role='separator'
					tabIndex={0}
					aria-label={label}
					aria-controls={paneId}
					aria-orientation='vertical'
					aria-valuemin={0}
					aria-valuemax={split.maxSize}
					aria-valuenow={split.collapsed ? 0 : split.size}
					aria-valuetext={split.collapsed ? 'Collapsed' : `${split.size} pixels`}>
					<span className='side-split-grip' aria-hidden='true' />
				</div>
			)}
			{open && (
				<div id={paneId} className='side-split-pane'>
					<div className='side-split-pane-inner'>{pane}</div>
				</div>
			)}
			{open && !overlay && <div className='side-split-overlay' aria-hidden='true' />}
		</div>
	);
}
