import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { CLIPBOARD_MAX_BYTES, clipboardApi, type ClipboardCurrent } from '../../../utils/api_request/clipboard';
import { formatBytes } from '../../../utils/format';
import usePolling from '../../System/usePolling';
import { copyToDevice, errorMessage } from '../helpers/clipboard';
import { byteLength } from '../helpers/text';

const POLL_MS = 2500;

/** Identifies the current (newest) entry, so polling only downloads the full text when it changed. */
function versionOf(current: ClipboardCurrent | null | undefined): string {
	return current ? `${current.id}:${current.created}` : 'empty';
}

type Options = {
	/** Called after a successful save, e.g. to refresh the library immediately. */
	onSaved?: () => void;
};

/**
 * Shared clipboard editor (legacy refreshClipboard/publishClipboard/copyClipboard). Polling never overwrites
 * unpublished edits or text while the field is focused; focusing alone does not mark the text dirty.
 * The current entry comes from the history response's `current`, not `items[0]` (pins and sort reorder items).
 */
export default function useClipboard({ onSaved }: Options = {}) {
	const [text, setTextState] = useState('');
	const [dirty, setDirty] = useState(false);
	const [updated, setUpdated] = useState<string | null>(null);
	const [currentId, setCurrentId] = useState<number | null>(null);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState('');
	const field = useRef<HTMLTextAreaElement | null>(null);
	const applied = useRef('');
	const dirtyRef = useRef(false);
	const generation = useRef(0);
	const inFlight = useRef(false);
	const savedRef = useRef(onSaved);
	savedRef.current = onSaved;

	const load = useCallback(async (force = false) => {
		// A background poll never supersedes a request still in flight: on a slow link every poll would
		// otherwise invalidate the previous one and nothing would ever be applied.
		if (!force && inFlight.current) return;
		const generationAtStart = ++generation.current;
		inFlight.current = true;
		try {
			const list = await clipboardApi.history({ limit: 1 });
			if (generationAtStart !== generation.current) return;
			const current = list.current ?? null;
			setUpdated(current?.created ?? null);
			setCurrentId(current?.id ?? null);
			const focused = field.current !== null && document.activeElement === field.current;
			const changed = versionOf(current) !== applied.current;
			// Never overwrite unsaved edits or a focused field; the text is fetched once it can be shown.
			if (force || (changed && !dirtyRef.current && !focused)) {
				const data = current ? await clipboardApi.get() : { id: null, text: '', updated: null };
				if (generationAtStart !== generation.current) return;
				setTextState(data.text);
				applied.current = versionOf(current);
				dirtyRef.current = false;
				setDirty(false);
			}
			setError('');
		} catch (cause) {
			if (generationAtStart === generation.current) setError(errorMessage(cause));
		} finally {
			if (generationAtStart === generation.current) {
				inFlight.current = false;
				setLoading(false);
			}
		}
	}, []);

	useEffect(() => {
		void load();
	}, [load]);
	// Paused while the tab is hidden; returning to the tab refreshes immediately.
	const poll = useCallback(() => void load(), [load]);
	usePolling(poll, POLL_MS, true);

	const setText = useCallback((value: string) => {
		setTextState(value);
		dirtyRef.current = true;
		setDirty(true);
	}, []);

	const bytes = useMemo(() => byteLength(text), [text]);
	const tooLong = bytes > CLIPBOARD_MAX_BYTES;

	const save = useCallback(async () => {
		if (tooLong) {
			toast.error(`Clipboard text is limited to ${formatBytes(CLIPBOARD_MAX_BYTES)}.`);
			return;
		}
		setSaving(true);
		// Abandon any poll in flight so it cannot overwrite the text being saved.
		generation.current += 1;
		inFlight.current = false;
		try {
			await clipboardApi.set(text);
			dirtyRef.current = false;
			setDirty(false);
			toast.success('Shared clipboard updated for everyone');
			savedRef.current?.();
			await load(true);
		} catch (cause) {
			toast.error(errorMessage(cause));
		} finally {
			setSaving(false);
		}
	}, [text, tooLong, load]);

	const copy = useCallback(async () => {
		if (!text) {
			toast.error('There is no shared text to copy.');
			return;
		}
		try {
			await copyToDevice(text, field.current);
			toast.success('Copied to this device');
		} catch (cause) {
			toast.error(errorMessage(cause));
		}
	}, [text]);

	const reload = useCallback(() => load(true), [load]);

	/** Puts text in the editor as an unsaved change; it becomes current only when saved. */
	const restoreText = useCallback(
		(value: string) => {
			setText(value);
			field.current?.focus();
		},
		[setText],
	);

	/** Empties the text box locally (an unsaved change) and focuses it. Returns the previous text for undo. */
	const clear = useCallback(() => {
		const previous = text;
		setText('');
		field.current?.focus();
		return previous;
	}, [text, setText]);

	return {
		text,
		setText,
		dirty,
		updated,
		currentId,
		loading,
		saving,
		error,
		bytes,
		tooLong,
		save,
		copy,
		reload,
		restoreText,
		clear,
		field,
	};
}
