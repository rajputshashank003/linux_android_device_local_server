import { useCallback, useState } from 'react';

/** Selection mode plus a set of selected ids, pruned to what is still listed. */
export default function useSelection(visibleIds: () => number[]) {
	const [selecting, setSelectingState] = useState(false);
	const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());

	const setSelecting = useCallback((on: boolean) => {
		setSelectingState(on);
		if (!on) setSelected(new Set());
	}, []);
	const toggleSelected = useCallback((id: number) => {
		setSelected((value) => {
			const next = new Set(value);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	}, []);
	const selectAll = useCallback(() => setSelected(new Set(visibleIds())), [visibleIds]);
	const clearSelection = useCallback(() => setSelected(new Set()), []);
	/** Drops ids that are no longer listed (deleted elsewhere, filtered out); keeps the same set when nothing changed. */
	const prune = useCallback((ids: number[]) => {
		const visible = new Set(ids);
		setSelected((value) =>
			value.size && [...value].some((id) => !visible.has(id)) ? new Set([...value].filter((id) => visible.has(id))) : value,
		);
	}, []);

	return { selecting, setSelecting, selected, toggleSelected, selectAll, clearSelection, prune };
}
