import { useCallback, useRef } from 'react';
import toast from 'react-hot-toast';
import type { ConfirmOptions } from '../../components/Dialog/DialogContext';
import { countLines, hasNewline } from './helpers';

type Options = {
	getSelection: () => string;
	paste: (text: string) => void;
	focus: () => void;
	confirm: (options: ConfirmOptions) => Promise<boolean>;
	/** Appended to toast ids, so two panes do not replace each other's messages. */
	toastSuffix?: string;
};

export type ClipboardApi = {
	copy: () => Promise<void>;
	/** Pastes `text`, or reads the clipboard when `text` is null (toolbar button, Ctrl/Cmd+Shift+V). */
	pasteText: (text: string | null) => Promise<void>;
};

/** Hidden-textarea copy for browsers without the async Clipboard API (plain http on a LAN). */
const legacyCopy = (text: string): boolean => {
	const area = document.createElement('textarea');
	area.value = text;
	area.setAttribute('readonly', '');
	area.className = 'term-offscreen';
	document.body.append(area);
	area.select();
	let ok = false;
	try {
		ok = document.execCommand('copy');
	} catch {
		ok = false;
	}
	area.remove();
	return ok;
};

/** Copy and paste with legacy parity: multi-line pastes need confirmation; size never blocks a paste. */
const useClipboard = ({ getSelection, paste, focus, confirm, toastSuffix = '' }: Options): ClipboardApi => {
	const copyId = `term-copy${toastSuffix}`;
	const pasteId = `term-paste${toastSuffix}`;
	const busyRef = useRef(false);

	const copy = useCallback(async () => {
		const text = getSelection();
		if (!text) {
			toast('Select text first', { id: copyId });
			return;
		}
		let ok = false;
		try {
			if (navigator.clipboard?.writeText) {
				await navigator.clipboard.writeText(text);
				ok = true;
			}
		} catch {
			ok = false;
		}
		if (!ok) ok = legacyCopy(text);
		if (ok) toast.success('Copied', { id: copyId });
		else toast.error('Clipboard access is unavailable in this browser.', { id: copyId });
		focus();
	}, [copyId, focus, getSelection]);

	const pasteText = useCallback(
		async (given: string | null) => {
			if (busyRef.current) return;
			busyRef.current = true;
			try {
				let text = given ?? '';
				if (given === null) {
					try {
						if (!navigator.clipboard?.readText) throw new Error('unsupported');
						text = await navigator.clipboard.readText();
					} catch {
						toast.error('Clipboard access was blocked. Use Ctrl+V (⌘V) or long-press → Paste instead.', { id: pasteId });
						return;
					}
				}
				if (!text) return;
				if (hasNewline(text)) {
					const lines = countLines(text);
					const ok = await confirm({
						title: 'Paste multiple lines?',
						message: `This text has ${lines} line${lines === 1 ? '' : 's'}. Pasting it may run one or more shell commands.`,
						confirmLabel: 'Paste',
					});
					if (!ok) return;
				}
				paste(text);
			} finally {
				busyRef.current = false;
				focus();
			}
		},
		[confirm, focus, paste, pasteId],
	);

	return { copy, pasteText };
};

export default useClipboard;
