import { useCallback, useRef, useState } from 'react';

/** Drag-and-drop file target. Counts enter/leave pairs so child elements don't flicker the overlay. */
export default function useFileDrop(enabled: boolean, onFiles: (files: File[]) => void) {
	const [active, setActive] = useState(false);
	const depth = useRef(0);
	const hasFiles = (event: React.DragEvent) => [...event.dataTransfer.types].includes('Files');
	const onDragEnter = useCallback(
		(event: React.DragEvent) => {
			if (!enabled || !hasFiles(event)) return;
			event.preventDefault();
			depth.current += 1;
			setActive(true);
		},
		[enabled],
	);
	const onDragOver = useCallback(
		(event: React.DragEvent) => {
			if (!enabled || !hasFiles(event)) return;
			event.preventDefault();
			event.dataTransfer.dropEffect = 'copy';
		},
		[enabled],
	);
	const onDragLeave = useCallback(() => {
		depth.current = Math.max(0, depth.current - 1);
		if (!depth.current) setActive(false);
	}, []);
	const onDrop = useCallback(
		(event: React.DragEvent) => {
			if (!enabled) return;
			event.preventDefault();
			depth.current = 0;
			setActive(false);
			const list = [...event.dataTransfer.files];
			if (list.length) onFiles(list);
		},
		[enabled, onFiles],
	);
	return { active, props: { onDragEnter, onDragOver, onDragLeave, onDrop } };
}
