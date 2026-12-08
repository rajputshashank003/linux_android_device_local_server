import { useEffect, useId, useRef, useState } from 'react';
import { Ellipsis } from 'lucide-react';
import type { ToolbarAction } from './Toolbar';

/** Compact "More" menu used on narrow screens for the toolbar actions that do not fit. */
export default function OverflowMenu({ actions }: { actions: ToolbarAction[] }): React.JSX.Element {
	const [open, setOpen] = useState(false);
	const menuId = useId();
	const rootRef = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (!open) return undefined;
		const outside = (event: PointerEvent) => {
			if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
		};
		const escape = (event: KeyboardEvent) => {
			if (event.key === 'Escape') setOpen(false);
		};
		document.addEventListener('pointerdown', outside);
		document.addEventListener('keydown', escape);
		rootRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus();
		return () => {
			document.removeEventListener('pointerdown', outside);
			document.removeEventListener('keydown', escape);
		};
	}, [open]);
	return (
		<div className='term-menu' ref={rootRef}>
			<button
				type='button'
				className='icon-button ghost sm'
				aria-label='More actions'
				aria-haspopup='menu'
				aria-expanded={open}
				aria-controls={open ? menuId : undefined}
				onClick={() => setOpen((value) => !value)}>
				<Ellipsis size={16} aria-hidden='true' />
			</button>
			{open && (
				<div className='term-menu-list' role='menu' id={menuId}>
					{actions.map(({ id, label, icon: Icon, onClick, disabled, danger }) => (
						<button
							key={id}
							type='button'
							role='menuitem'
							className={danger ? 'term-menu-item danger' : 'term-menu-item'}
							disabled={disabled}
							onClick={() => {
								setOpen(false);
								onClick();
							}}>
							<Icon size={15} aria-hidden='true' />
							{label}
						</button>
					))}
				</div>
			)}
		</div>
	);
}
