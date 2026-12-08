import { useEffect, useId, useRef, useState } from 'react';
import { Ellipsis } from 'lucide-react';
import type { FileAction } from './FileActions';

type RowMenuProps = {
	label: string;
	actions: FileAction[];
};

/** Compact `⋯` menu used on touch devices and in grid cards. */
export default function RowMenu({ label, actions }: RowMenuProps): React.JSX.Element {
	const [open, setOpen] = useState(false);
	const root = useRef<HTMLDivElement>(null);
	const trigger = useRef<HTMLButtonElement>(null);
	const menuId = useId();
	useEffect(() => {
		if (!open) return;
		const close = (event: MouseEvent | KeyboardEvent) => {
			if (event instanceof KeyboardEvent) {
				if (event.key !== 'Escape') return;
				setOpen(false);
				// The focused menu item unmounts; hand focus back to the trigger instead of losing it to <body>.
				trigger.current?.focus();
			} else if (!root.current?.contains(event.target as Node)) setOpen(false);
		};
		document.addEventListener('mousedown', close);
		document.addEventListener('keydown', close);
		root.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
		return () => {
			document.removeEventListener('mousedown', close);
			document.removeEventListener('keydown', close);
		};
	}, [open]);
	const toggle = (event: React.MouseEvent) => {
		event.stopPropagation();
		setOpen((value) => !value);
	};
	return (
		<div className='ws-menu' ref={root}>
			<button
				ref={trigger}
				type='button'
				className='icon-button ghost sm ws-menu-trigger'
				aria-label={`More actions for ${label}`}
				aria-haspopup='menu'
				aria-expanded={open}
				aria-controls={open ? menuId : undefined}
				onClick={toggle}>
				<Ellipsis />
			</button>
			{open && (
				<div className='ws-menu-list' role='menu' id={menuId} aria-label={`Actions for ${label}`}>
					{actions.map((action) => {
						const Icon = action.icon;
						const className = action.danger ? 'ws-menu-item is-danger' : 'ws-menu-item';
						const select = (event: React.MouseEvent) => {
							event.stopPropagation();
							setOpen(false);
							action.run?.();
						};
						return action.href ? (
							<a key={action.key} role='menuitem' className={className} href={action.href} onClick={select}>
								<Icon aria-hidden='true' />
								{action.label}
							</a>
						) : (
							<button key={action.key} type='button' role='menuitem' className={className} onClick={select}>
								<Icon aria-hidden='true' />
								{action.label}
							</button>
						);
					})}
				</div>
			)}
		</div>
	);
}
