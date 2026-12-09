import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react';

export type MenuEntry = {
	key: string;
	label: string;
	icon?: LucideIcon;
	danger?: boolean;
	/** Renders the entry as a radio item (e.g. the folder an entry is already in). */
	checked?: boolean;
	disabled?: boolean;
	run?: () => void;
	/** Opens in place of the menu, with a Back item (works the same on touch and keyboard). */
	submenu?: MenuEntry[];
};

type Props = {
	label: string;
	triggerLabel: string;
	trigger: ReactNode;
	entries: MenuEntry[];

	triggerClassName?: string;
	/** Opens above the trigger (used by the bottom action bar). */
	up?: boolean;
	disabled?: boolean;
};

/** Accessible popup menu: arrow keys, Home/End, Escape returns focus to the trigger, outside click closes. */
export default function ClipboardMenu({ label, triggerLabel, trigger, entries, triggerClassName, up, disabled }: Props): React.JSX.Element {
	const [open, setOpen] = useState(false);
	const [sub, setSub] = useState<MenuEntry | null>(null);
	const root = useRef<HTMLDivElement>(null);
	const button = useRef<HTMLButtonElement>(null);
	const menuId = useId();

	const close = (refocus: boolean) => {
		setOpen(false);
		setSub(null);
		if (refocus) button.current?.focus();
	};

	useEffect(() => {
		if (!open) return undefined;
		const outside = (event: MouseEvent) => {
			if (!root.current?.contains(event.target as Node)) {
				setOpen(false);
				setSub(null);
			}
		};
		document.addEventListener('mousedown', outside);
		return () => document.removeEventListener('mousedown', outside);
	}, [open]);

	useEffect(() => {
		if (open) root.current?.querySelector<HTMLElement>('[role^="menuitem"]:not([disabled])')?.focus();
	}, [open, sub]);

	const onKeyDown = (event: React.KeyboardEvent) => {
		const items = [...(root.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([disabled])') ?? [])];
		const index = items.indexOf(document.activeElement as HTMLElement);
		let next: HTMLElement | undefined;
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			if (sub) setSub(null);
			else close(true);
			return;
		}
		if (event.key === 'Tab') {
			close(false);
			return;
		}
		if (event.key === 'ArrowDown') next = items[(index + 1) % items.length];
		else if (event.key === 'ArrowUp') next = items[(index - 1 + items.length) % items.length];
		else if (event.key === 'Home') next = items[0];
		else if (event.key === 'End') next = items[items.length - 1];
		else if (event.key === 'ArrowLeft' && sub) {
			event.preventDefault();
			setSub(null);
			return;
		}
		if (next) {
			event.preventDefault();
			next.focus();
		}
	};

	const toggle = (event: React.MouseEvent) => {
		event.stopPropagation();
		if (open) close(false);
		else setOpen(true);
	};

	const choose = (entry: MenuEntry) => {
		if (entry.submenu) {
			setSub(entry);
			return;
		}
		close(true);
		entry.run?.();
	};

	const shown = sub?.submenu ?? entries;
	const hasRadios = shown.some((entry) => entry.checked !== undefined);
	return (
		<div className='ws-menu' ref={root} onKeyDown={open ? onKeyDown : undefined}>
			<button
				ref={button}
				type='button'
				className={triggerClassName ?? 'icon-button ghost sm'}
				aria-label={triggerLabel}
				aria-haspopup='menu'
				aria-expanded={open}
				aria-controls={open ? menuId : undefined}
				disabled={disabled}
				onClick={toggle}>
				{trigger}
			</button>
			{open && (
				<div
					className={up ? 'ws-menu-list ws-clip-menu is-up' : 'ws-menu-list ws-clip-menu'}
					role='menu'
					id={menuId}
					aria-label={sub?.label ?? label}>
					{sub && (
						<button type='button' role='menuitem' className='ws-menu-item ws-clip-menu-back' onClick={() => setSub(null)}>
							<ChevronLeft aria-hidden='true' />
							{sub.label}
						</button>
					)}
					{shown.map((entry) => {
						const Icon = entry.icon;
						const radio = entry.checked !== undefined;
						return (
							<button
								key={entry.key}
								type='button'
								role={radio ? 'menuitemradio' : 'menuitem'}
								aria-checked={radio ? entry.checked : undefined}
								aria-haspopup={entry.submenu ? 'menu' : undefined}
								className={entry.danger ? 'ws-menu-item is-danger' : 'ws-menu-item'}
								disabled={entry.disabled}
								onClick={() => choose(entry)}>
								{hasRadios ? (
									<Check aria-hidden='true' className={entry.checked ? undefined : 'ws-clip-invisible'} />
								) : (
									Icon && <Icon aria-hidden='true' />
								)}
								<span className='ws-clip-menu-text'>{entry.label}</span>
								{entry.submenu && <ChevronRight aria-hidden='true' className='ws-clip-menu-chevron' />}
							</button>
						);
					})}
				</div>
			)}
		</div>
	);
}
