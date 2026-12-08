import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { CLIPBOARD_MAX_BYTES, clipboardApi } from '../../../utils/api_request/clipboard';
import { byteLength } from '../helpers/text';

const POLL_MS = 2500;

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
	const field = useRef<HTMLTextAreaElement | null>(null);
	const dirtyRef = useRef(false);
	const generation = useRef(0);

	const load = useCallback(async (force = false) => {
		const current = ++generation.current;
		try {
			const data = await clipboardApi.get();
			if (current !== generation.current) return;
			const focused = field.current !== null && document.activeElement === field.current;
			if (force || (!dirtyRef.current && !focused)) {
				setTextState(data.text);
				dirtyRef.current = false;
				setDirty(false);
			}
			setUpdated(data.updated);
			setError('');
		} catch (cause) {
			if (current === generation.current) setError(message(cause));
		} finally {
			if (current === generation.current) setLoading(false);
		}
	}, []);

	useEffect(() => {
		void load();
		const timer = window.setInterval(() => void load(), POLL_MS);
		return () => window.clearInterval(timer);
	}, [load]);

	const setText = useCallback((value: string) => {
		setTextState(value);
		dirtyRef.current = true;
		setDirty(true);
	}, []);

	const bytes = useMemo(() => byteLength(text), [text]);
	const tooLong = bytes > CLIPBOARD_MAX_BYTES;

	const save = useCallback(async () => {
		if (tooLong) {
			toast.error('Clipboard text is limited to 32 KiB.');
			return;
		}
		setSaving(true);
		generation.current += 1;
		try {
			const data = await clipboardApi.set(text);
			setTextState(data.text);
			setUpdated(data.updated);
			dirtyRef.current = false;
			setDirty(false);
			setError('');
			toast.success('Shared clipboard updated for everyone');
		} catch (cause) {
			toast.error(message(cause));
		} finally {
			setSaving(false);
		}
	}, [text, tooLong]);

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

	return { text, setText, dirty, updated, loading, saving, error, bytes, tooLong, save, copy, reload, field };
}
