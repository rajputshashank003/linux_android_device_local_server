import { useId, useLayoutEffect } from 'react';
import useSplitDrag, { type SplitDragOptions } from './useSplitDrag';
import './SplitPane.css';

export type SplitPaneProps = SplitDragOptions & {
	/** Accessible name of the separator, e.g. "Resize terminals". */
	label: string;
	first: React.ReactNode;
	/** `null` renders the first pane alone (no separator); its element stays mounted, so toggling never remounts it. */
	second: React.ReactNode | null;
	className?: string;
	/** Extra attributes for the root (e.g. data-* hooks for screen CSS). */
	rootProps?: React.HTMLAttributes<HTMLDivElement> & Record<`data-${string}`, string | undefined>;
};

/**
 * Two resizable panes with a WAI-ARIA window splitter between them (role=separator, arrows/Home/End/Enter,
 * double-click resets). Dragging writes a CSS variable once per frame and commits on pointerup; see useSplitDrag.
 * Screens style the gutter with `--split-gap` and size panes with their own content; panes always fill their slot.
 */
export default function SplitPane({ label, first, second, className, rootProps, ...options }: SplitPaneProps): React.JSX.Element {
	const { rootRef, separatorRef, separatorHandlers, initialRatio, refresh } = useSplitDrag(options);
	const firstId = useId();
	const secondId = useId();
	const single = second === null || second === undefined || second === false;
	// Opening the second pane mounts the separator: measure again so the first frame is already the right size.
	useLayoutEffect(() => {
		refresh();
	}, [single, refresh]);
	const style = { '--split-ratio': initialRatio } as React.CSSProperties;
	return (
		<div
			{...rootProps}
			ref={rootRef}
			className={className ? `split ${className}` : 'split'}
			data-orientation={options.orientation}
			data-single={single ? 'true' : undefined}
			style={style}>
			<div className='split-pane' data-pane='first' id={firstId}>
				{first}
			</div>
			{!single && (
				<>
					<div
						ref={separatorRef}
						className='split-separator'
						role='separator'
						tabIndex={0}
						aria-label={label}
						aria-controls={firstId}
						aria-orientation={options.orientation === 'horizontal' ? 'vertical' : 'horizontal'}
						aria-valuenow={Math.round(initialRatio * 100)}
						aria-valuemin={0}
						aria-valuemax={100}
						{...separatorHandlers}>
						<span className='split-grip' aria-hidden='true' />
					</div>
					<div className='split-pane' data-pane='second' id={secondId}>
						{second}
					</div>
				</>
			)}
			<div className='split-overlay' aria-hidden='true' />
		</div>
	);
}
