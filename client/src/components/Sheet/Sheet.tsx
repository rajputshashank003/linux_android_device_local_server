import { useEffect, useRef, useState, type ReactNode } from 'react';

import './Sheet.css';

const FOCUSABLE =
	'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export type SheetSnap = 'half' | 'full';

type SheetProps = {
	open: boolean;
	label: string;
	onClose: () => void;
	children: ReactNode;
	snap?: SheetSnap;
	onSnap?: (snap: SheetSnap) => void;
	/** Content above the body, under the drag handle (for example the panel header). */
	header?: ReactNode;
	/** The page above stays usable at half height, so no scrim there by default. */
	modal?: boolean;
};

/** Drag distance (px) that changes the snap point or closes, and the flick speed (px/ms) that does the same. */
export const DRAG_THRESHOLD = 64;
export const FLICK_SPEED = 0.5;

/** Where a drag that ended `distance` px lower (negative = higher) at `speed` px/ms goes from `snap`. */
export const next_snap = (snap: SheetSnap, distance: number, speed: number): SheetSnap | 'close' => {
	const down = distance > DRAG_THRESHOLD || speed > FLICK_SPEED;
	const up = distance < -DRAG_THRESHOLD || speed < -FLICK_SPEED;
	if (down) return snap === 'full' ? 'half' : 'close';
	if (up) return 'full';
	return snap;
};

/**
 * A bottom sheet for phones: half height (the page above stays visible and usable) or full height. Drag the handle,
 * or use its button, to change height; drag down from half, press Escape or tap the scrim (full height) to close.
 * It sits above the on-screen keyboard (visualViewport) and the safe area.
 */
export default function Sheet({
	open,
	label,
	onClose,
	children,
	snap = 'half',
	onSnap,
	header,
	modal,
}: SheetProps): React.JSX.Element | null {
	const [drag, setDrag] = useState(0);
	const [keyboard, setKeyboard] = useState(0);
	const start = useRef<{ y: number; t: number; id: number } | null>(null);
	const last = useRef<{ y: number; t: number }>({ y: 0, t: 0 });
	const section = useRef<HTMLElement>(null);
	const show_scrim = modal ?? snap === 'full';

	// Focus moves into the sheet when it opens and back to where it was when it closes (keyboard and screen readers
	// would otherwise have to walk the whole page to reach it, and land on <body> after it closes).
	useEffect(() => {
		if (!open) return;
		const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		const node = section.current;
		node?.focus({ preventScroll: true });
		return () => {
			const inside = !document.activeElement || document.activeElement === document.body || node?.contains(document.activeElement);
			if (inside && before?.isConnected) before.focus({ preventScroll: true });
		};
	}, [open]);

	useEffect(() => {
		if (!open) return;
		const key = (event: KeyboardEvent) => {
			const target = event.target instanceof Element ? event.target : null;
			// A menu or list inside (or outside) the sheet closes first; Escape there is not for the sheet.
			if (event.key === 'Escape' && !event.defaultPrevented && !target?.closest('[role="menu"], [role="listbox"]')) onClose();
			// Full height is modal: Tab stays inside the sheet.
			if (event.key === 'Tab' && show_scrim && section.current) {
				const items = Array.from(section.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((item) => !item.closest('[hidden]'));
				if (!items.length) return;
				const first = items[0];
				const end = items[items.length - 1];
				const active = document.activeElement;
				if (event.shiftKey && (active === first || active === section.current)) {
					event.preventDefault();
					end.focus();
				} else if (!event.shiftKey && active === end) {
					event.preventDefault();
					first.focus();
				} else if (!section.current.contains(active)) {
					event.preventDefault();
					first.focus();
				}
			}
		};
		document.addEventListener('keydown', key);
		return () => document.removeEventListener('keydown', key);
	}, [onClose, open, show_scrim]);

	useEffect(() => {
		const view = window.visualViewport;
		if (!open || !view) return;
		const update = () => setKeyboard(Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop)));
		update();
		view.addEventListener('resize', update);
		view.addEventListener('scroll', update);
		return () => {
			view.removeEventListener('resize', update);
			view.removeEventListener('scroll', update);
		};
	}, [open]);

	if (!open) return null;

	const pointer_down = (event: React.PointerEvent<HTMLDivElement>) => {
		if (event.button !== 0) return;
		start.current = { y: event.clientY, t: event.timeStamp, id: event.pointerId };
		last.current = { y: event.clientY, t: event.timeStamp };
		event.currentTarget.setPointerCapture?.(event.pointerId);
	};
	const pointer_move = (event: React.PointerEvent<HTMLDivElement>) => {
		if (!start.current || event.pointerId !== start.current.id) return;
		last.current = { y: event.clientY, t: event.timeStamp };
		setDrag(event.clientY - start.current.y);
	};
	const pointer_up = (event: React.PointerEvent<HTMLDivElement>) => {
		const begin = start.current;
		start.current = null;
		if (!begin || event.pointerId !== begin.id) return;
		const distance = event.clientY - begin.y;
		const elapsed = Math.max(1, event.timeStamp - last.current.t + 16);
		const speed = (event.clientY - last.current.y) / elapsed;
		setDrag(0);
		const target = next_snap(snap, distance, speed);
		if (target === 'close') onClose();
		else if (target !== snap) onSnap?.(target);
	};
	const toggle = () => onSnap?.(snap === 'full' ? 'half' : 'full');
	const style = {
		'--sheet-drag': `${Math.max(drag, snap === 'full' ? 0 : -120)}px`,
		'--sheet-keyboard': `${keyboard}px`,
	} as React.CSSProperties;

	return (
		<>
			{show_scrim && <div className='sheet-scrim' aria-hidden='true' onClick={onClose} />}
			<section
				ref={section}
				tabIndex={-1}
				className='sheet'
				data-snap={snap}
				data-dragging={drag !== 0 ? 'true' : undefined}
				style={style}
				role='dialog'
				aria-modal={show_scrim}
				aria-label={label}>
				<div
					className='sheet-grab'
					onPointerDown={pointer_down}
					onPointerMove={pointer_move}
					onPointerUp={pointer_up}
					onPointerCancel={pointer_up}>
					<button
						type='button'
						className='sheet-handle'
						aria-label={snap === 'full' ? 'Make the panel half height' : 'Make the panel full height'}
						data-tooltip=''
						onClick={toggle}
					/>
				</div>
				{header}
				<div className='sheet-body'>{children}</div>
			</section>
		</>
	);
}
