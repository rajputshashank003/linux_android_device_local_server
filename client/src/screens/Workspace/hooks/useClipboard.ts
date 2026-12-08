import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { CLIPBOARD_MAX_BYTES, clipboardApi, type ClipboardHistoryItem } from '../../../utils/api_request/clipboard';
import { formatBytes } from '../../../utils/format';
import usePolling from '../../System/usePolling';
import { byteLength } from '../helpers/text';

const POLL_MS = 2500;

/** Identifies the newest history entry, so polling only downloads the full text when it changed. */
function versionOf(item: ClipboardHistoryItem | undefined): string {
	return item ? `${item.id}:${item.created}` : 'empty';
}

function message(cause: unknown): string {
	return cause instanceof Error ? cause.message : 'Request failed.';
}

async function copyToDevice(text: string, field: HTMLTextAreaElement | null): Promise<void> {
	try {
		await navigator.clipboard.writeText(text);
	} catch {
		if (!field) throw new Error('Copy was blocked by this browser.');
		field.focus();
		field.select();
		if (!document.execCommand?.('copy')) throw new Error('Copy was blocked by this browser. Select the text and copy it manually.');
	}
}

/**
 * Shared clipboard (legacy refreshClipboard/publishClipboard/copyClipboard). Polling never overwrites
 * unpublished edits or text while the field is focused; focusing alone does not mark the text dirty.
 */
export default function useClipboard() {
	const [text, setTextState] = useState('');
	const [dirty, setDirty] = useState(false);
	const [updated, setUpdated] = useState<string | null>(null);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState('');
	const [history, setHistory] = useState<ClipboardHistoryItem[]>([]);
	const [busyId, setBusyId] = useState<number | null>(null);
	const field = useRef<HTMLTextAreaElement | null>(null);
	const applied = useRef('');
	const dirtyRef = useRef(false);
	const generation = useRef(0);
	const inFlight = useRef(false);

	const load = useCallback(async (force = false) => {
		// A background poll never supersedes a request still in flight: on a slow link every poll would
		// otherwise invalidate the previous one and nothing would ever be applied.
		if (!force && inFlight.current) return;
		const current = ++generation.current;
		inFlight.current = true;
		try {
			const list = await clipboardApi.history();
			if (current !== generation.current) return;
			setHistory(list.items);
			const latest = list.items[0];
			setUpdated(latest?.created ?? null);
			const focused = field.current !== null && document.activeElement === field.current;
			const changed = versionOf(latest) !== applied.current;
			// Never overwrite unsaved edits or a focused field; the text is fetched once it can be shown.
			if (force || (changed && !dirtyRef.current && !focused)) {
				const data = latest ? await clipboardApi.get() : { id: null, text: '', updated: null };
				if (current !== generation.current) return;
				setTextState(data.text);
				applied.current = versionOf(latest);
				dirtyRef.current = false;
				setDirty(false);
			}
			setError('');
		} catch (cause) {
			if (current === generation.current) setError(message(cause));
		} finally {
			if (current === generation.current) {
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
			await load(true);
		} catch (cause) {
			toast.error(message(cause));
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
			toast.error(message(cause));
		}
	}, [text]);

	const reload = useCallback(() => load(true), [load]);

	const withEntry = useCallback(async (id: number, action: (text: string) => Promise<void> | void) => {
		setBusyId(id);
		try {
			const entry = await clipboardApi.entry(id);
			await action(entry.text);
		} catch (cause) {
			toast.error(message(cause));
		} finally {
			setBusyId(null);
		}
	}, []);

	/** Puts an older entry back in the editor; it becomes current only when saved. */
	const restore = useCallback(
		(id: number) =>
			withEntry(id, (value) => {
				setText(value);
				field.current?.focus();
			}),
		[withEntry, setText],
	);

	const copyEntry = useCallback(
		(id: number) =>
			withEntry(id, async (value) => {
				await copyToDevice(value, null);
				toast.success('Copied to this device');
			}),
		[withEntry],
	);

	const remove = useCallback(
		async (id: number) => {
			setBusyId(id);
			try {
				await clipboardApi.remove(id);
				setHistory((items) => items.filter((item) => item.id !== id));
				toast.success('Removed from history');
				await load();
			} catch (cause) {
				toast.error(message(cause));
			} finally {
				setBusyId(null);
			}
		},
		[load],
	);

	const clearAll = useCallback(async () => {
		try {
			await clipboardApi.clear();
			setHistory([]);
			toast.success('Clipboard history cleared');
			await load(!dirtyRef.current);
		} catch (cause) {
			toast.error(message(cause));
		}
	}, [load]);

	return {
		text,
		setText,
		dirty,
		updated,
		loading,
		saving,
		error,
		bytes,
		tooLong,
		save,
		copy,
		reload,
		field,
		history,
		busyId,
		restore,
		copyEntry,
		remove,
		clearAll,
	};
}
