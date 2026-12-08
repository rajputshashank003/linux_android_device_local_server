import { useEffect, useRef, useState } from 'react';

/** Open state for a small popover that closes on outside click or Escape. */
const usePopover = <T extends HTMLElement>() => {
	const [open, setOpen] = useState(false);
	const ref = useRef<T>(null);
	useEffect(() => {
		if (!open) return;
		const onPointer = (event: MouseEvent) => {
			if (!ref.current?.contains(event.target as Node)) setOpen(false);
		};
		const onKey = (event: KeyboardEvent) => {
			if (event.key === 'Escape') setOpen(false);
		};
		document.addEventListener('mousedown', onPointer);
		document.addEventListener('keydown', onKey);
		return () => {
			document.removeEventListener('mousedown', onPointer);
			document.removeEventListener('keydown', onKey);
		};
	}, [open]);
	return { open, setOpen, ref };
};

export default usePopover;
