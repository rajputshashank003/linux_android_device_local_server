import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent, type RefObject } from 'react';
import { clipboardApi, type ClipboardFolder } from '../../utils/api_request/clipboard';
import {
	MAX_MENTIONS,
	mention_key,
	mention_options,
	mention_trigger,
	remove_trigger,
	type ContextMention,
	type MentionTrigger,
} from '../../utils/mentions';

const FOLDER_CACHE_MS = 30_000;

type Options = {
	draft: string;
	setDraft: (value: string) => void;
	input: RefObject<HTMLTextAreaElement | null>;
};

export type MentionsApi = ReturnType<typeof useMentions>;

/** "@" mention state for one composer: the picked sources, the open menu and its keyboard handling. */
export default function useMentions({ draft, setDraft, input }: Options) {
	const [picked, set_picked] = useState<ContextMention[]>([]),
		[trigger, set_trigger] = useState<MentionTrigger | null>(null),
		[folders, set_folders] = useState<ClipboardFolder[]>([]),
		[active, set_active] = useState(0),
		[folders_error, set_folders_error] = useState(false),
		[folders_loading, set_folders_loading] = useState(false);
	const loaded_at = useRef(0),
		pending_caret = useRef<number | null>(null);

	// Put the caret where the removed "@query" was, in the same commit as the new text, so typing never lands elsewhere.
	useLayoutEffect(() => {
		const node = input.current;
		if (pending_caret.current === null || !node) return;
		node.focus();
		node.setSelectionRange(pending_caret.current, pending_caret.current);
		pending_caret.current = null;
	}, [draft, input]);

	const options = useMemo(() => (trigger ? mention_options(folders, trigger.query, picked) : []), [trigger, folders, picked]);
	const full = picked.length >= MAX_MENTIONS;
	const open = Boolean(trigger) && !full;

	const load_folders = useCallback(() => {
		if (Date.now() - loaded_at.current < FOLDER_CACHE_MS) return;
		loaded_at.current = Date.now();
		set_folders_loading(true);
		clipboardApi
			.folders()
			.then((result) => {
				set_folders(result.folders ?? []);
				set_folders_error(false);
			})
			.catch(() => {
				loaded_at.current = 0;
				set_folders_error(true);
			})
			.finally(() => set_folders_loading(false));
	}, []);

	const update_trigger = useCallback(
		(text: string, caret: number) => {
			const next = mention_trigger(text, caret);
			set_trigger(next);
			set_active(0);
			if (next) load_folders();
		},
		[load_folders],
	);

	const on_change = useCallback(
		(event: ChangeEvent<HTMLTextAreaElement>) => {
			setDraft(event.target.value);
			update_trigger(event.target.value, event.target.selectionStart ?? event.target.value.length);
		},
		[setDraft, update_trigger],
	);

	const close = useCallback(() => set_trigger(null), []);

	const select = useCallback(
		(option: ContextMention) => {
			if (!trigger) return;
			const next = remove_trigger(draft, trigger);
			setDraft(next.text);
			set_picked((current) =>
				current.length >= MAX_MENTIONS || current.some((item) => mention_key(item) === mention_key(option))
					? current
					: [...current, option],
			);
			set_trigger(null);
			pending_caret.current = next.caret;
		},
		[trigger, draft, setDraft],
	);

	/** Returns true when the key was used by the open menu and the composer must ignore it. */
	const on_key_down = useCallback(
		(event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
			if (!open) return false;
			if (event.key === 'Escape') {
				event.preventDefault();
				close();
				return true;
			}
			if (!options.length) return false;
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault();
				const step = event.key === 'ArrowDown' ? 1 : -1;
				set_active((index) => (index + step + options.length) % options.length);
				return true;
			}
			if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') {
				event.preventDefault();
				select(options[Math.min(active, options.length - 1)]);
				return true;
			}
			return false;
		},
		[open, options, active, select, close],
	);

	const on_select_caret = useCallback(() => {
		const node = input.current;
		if (node) update_trigger(node.value, node.selectionStart ?? node.value.length);
	}, [input, update_trigger]);

	const remove = useCallback((key: string) => set_picked((current) => current.filter((item) => mention_key(item) !== key)), []);
	const clear = useCallback(() => set_picked([]), []);
	const restore = useCallback((list: ContextMention[]) => set_picked((current) => (current.length ? current : list)), []);

	return {
		picked,
		options,
		active,
		open,
		folders_error,
		folders_loading,
		on_change,
		on_key_down,
		on_select_caret,
		select,
		close,
		remove,
		clear,
		restore,
		set_active,
	};
}
