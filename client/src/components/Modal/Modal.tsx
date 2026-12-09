import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useIsEmbedded } from '../ToolPanel/embedded';

type ModalProps = {
	title: ReactNode;
	onClose: () => void;
	children: ReactNode;

	footer?: ReactNode;
	width?: number;
	className?: string;
	bodyClassName?: string;
};

const FOCUSABLE =
	'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Accessible modal: Escape and backdrop close it, focus is trapped and restored. */
export default function Modal({ title, onClose, children, footer, width, className, bodyClassName }: ModalProps): React.JSX.Element {
	const panel = useRef<HTMLDivElement>(null);
	// Inside the tool side panel the dialog covers only the panel, so the page behind it must keep scrolling.
	const embedded = useIsEmbedded();
	const titleId = useId();
	// Parents often pass a new inline `onClose` each render; keep the latest in a ref so the effect below runs
	// once per open. Re-running it would move focus back to the first control on every parent re-render.
	const closeRef = useRef(onClose);
	closeRef.current = onClose;
	useEffect(() => {
		const previous = document.activeElement as HTMLElement | null;
		const node = panel.current;
		const first = node?.querySelector<HTMLElement>('[data-autofocus]') ?? node?.querySelector<HTMLElement>(FOCUSABLE);
		first?.focus();
		const key = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				event.stopPropagation();
				closeRef.current();
				return;
			}
			if (event.key !== 'Tab' || !node) return;
			const items = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)];
			if (!items.length) return;
			const [head, tail] = [items[0], items[items.length - 1]];
			if (event.shiftKey && document.activeElement === head) {
				event.preventDefault();
				tail.focus();
			} else if (!event.shiftKey && document.activeElement === tail) {
				event.preventDefault();
				head.focus();
			}
		};
		document.addEventListener('keydown', key, true);
		const overflow = document.body.style.overflow;
		if (!embedded) document.body.style.overflow = 'hidden';
		return () => {
			document.removeEventListener('keydown', key, true);
			if (!embedded) document.body.style.overflow = overflow;
			previous?.focus?.();
		};
	}, [embedded]);
	return (
		<div
			className='modal-backdrop'
			onMouseDown={(event) => {
				if (event.target === event.currentTarget) onClose();
			}}>
			<div
				ref={panel}
				className={className ? `modal ${className}` : 'modal'}
				role='dialog'
				aria-modal='true'
				aria-labelledby={titleId}
				style={width ? { width: `min(${width}px, 100%)` } : undefined}>
				<div className='modal-header'>
					<h2 id={titleId}>{title}</h2>
					<button className='icon-button ghost sm' type='button' aria-label='Close' onClick={onClose}>
						<X aria-hidden='true' />
					</button>
				</div>
				<div className={bodyClassName ? `modal-body ${bodyClassName}` : 'modal-body'}>{children}</div>
				{footer && <div className='modal-footer'>{footer}</div>}
			</div>
		</div>
	);
}
