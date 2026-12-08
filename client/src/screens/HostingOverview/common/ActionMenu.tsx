import { useEffect, useId, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';

export type MenuItem = { key: string; label: string; onSelect: () => void; danger?: boolean; disabled?: boolean };

/** Small "⋯" overflow menu: click/Enter opens, Escape or outside click closes, arrow keys move focus. */
export default function ActionMenu({ label, items }: { label: string; items: MenuItem[] }): React.JSX.Element {
	const [open, setOpen] = useState(false);
	const root = useRef<HTMLDivElement>(null);
	const trigger = useRef<HTMLButtonElement>(null);
	const menuId = useId();

	useEffect(() => {
		if (!open) return;
		const onPointer = (event: PointerEvent) => {
			if (!root.current?.contains(event.target as Node)) setOpen(false);
		};
		document.addEventListener('pointerdown', onPointer);
		root.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();
		return () => document.removeEventListener('pointerdown', onPointer);
	}, [open]);

	const onKeyDown = (event: React.KeyboardEvent) => {
		if (event.key === 'Escape') {
			setOpen(false);
			trigger.current?.focus();
			return;
		}
		if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
		event.preventDefault();
		const options = [...(root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])];
		const index = options.indexOf(document.activeElement as HTMLButtonElement);
		const next = event.key === 'ArrowDown' ? index + 1 : index - 1;
		options[(next + options.length) % options.length]?.focus();
	};

	return (
		<div className='host-menu' ref={root} onKeyDown={onKeyDown}>
			<button
				ref={trigger}
				type='button'
				className='icon-button ghost'
				aria-label={label}
				aria-haspopup='menu'
				aria-expanded={open}
				aria-controls={open ? menuId : undefined}
				onClick={() => setOpen((value) => !value)}>
				<MoreHorizontal aria-hidden='true' />
			</button>
			{open && (
				<div className='host-menu-list' role='menu' id={menuId} aria-label={label}>
					{items.map((item) => (
						<button
							key={item.key}
							type='button'
							role='menuitem'
							className={item.danger ? 'is-danger' : undefined}
							disabled={item.disabled}
							onClick={() => {
								setOpen(false);
								item.onSelect();
							}}>
							{item.label}
						</button>
					))}
				</div>
			)}
		</div>
	);
}
