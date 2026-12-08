import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import { useDialog } from '../../components/Dialog/DialogContext';
import { agenticApi, type Conversation, type ConversationMessage } from '../../utils/api_request/agent';
import { errorText } from '../Agent/helpers';

/** Saved conversations for this browser's owner id, the open conversation and its messages. */
export default function useConversations(owner: string) {
	const [list, setList] = useState<Conversation[]>([]),
		[listState, setListState] = useState<'loading' | 'ready' | 'error'>('loading'),
		[listError, setListError] = useState(''),
		[activeId, setActiveId] = useState(''),
		[messages, setMessages] = useState<ConversationMessage[]>([]),
		[messagesLoading, setMessagesLoading] = useState(false),
		[search, setSearch] = useState('');
	const dialog = useDialog();
	const activeRef = useRef(''),
		openTicket = useRef(0);

	const reload = useCallback(async () => {
		try {
			const data = await agenticApi.conversations(owner);
			setList(data.conversations ?? []);
			setListState('ready');
			setListError('');
		} catch (error) {
			setListState((state) => (state === 'ready' ? state : 'error'));
			setListError(errorText(error, 'Chat history is unavailable.'));
		}
	}, [owner]);
	useEffect(() => {
		void reload();
	}, [reload]);

	const select = useCallback((id: string) => {
		activeRef.current = id;
		setActiveId(id);
	}, []);

	const open = useCallback(
		async (id: string) => {
			const ticket = ++openTicket.current;
			select(id);
			setMessages([]);
			setMessagesLoading(true);
			try {
				const data = await agenticApi.conversation(owner, id);
				if (ticket === openTicket.current && activeRef.current === id) setMessages(data.messages ?? []);
			} catch (error) {
				if (ticket === openTicket.current) toast.error(errorText(error, 'Conversation is unavailable.'));
			} finally {
				if (ticket === openTicket.current) setMessagesLoading(false);
			}
		},
		[owner, select],
	);

	/** Re-read the messages of `id` if it is still the open conversation. */
	const refreshMessages = useCallback(
		async (id: string) => {
			const data = await agenticApi.conversation(owner, id);
			if (activeRef.current === id) setMessages(data.messages ?? []);
		},
		[owner],
	);

	const startNew = useCallback(() => {
		openTicket.current++;
		select('');
		setMessages([]);
		setMessagesLoading(false);
	}, [select]);

	const create = useCallback(
		async (model: string) => {
			const created = await agenticApi.create(owner, model);
			setList((current) => [created, ...current.filter((entry) => entry.id !== created.id)]);
			select(created.id);
			return created.id;
		},
		[owner, select],
	);

	const rename = useCallback(
		async (item: Conversation) => {
			const title = await dialog.prompt({
				title: 'Rename conversation',
				label: 'Title',
				defaultValue: item.title,
				validate: (value) => (value.trim() ? null : 'Enter a title.'),
			});
			if (title === null || !title.trim() || title.trim() === item.title) return;
			try {
				await agenticApi.rename(owner, item.id, title.trim());
				setList((current) => current.map((entry) => (entry.id === item.id ? { ...entry, title: title.trim() } : entry)));
				toast.success('Conversation renamed.');
			} catch (error) {
				toast.error(`Rename failed: ${errorText(error, 'unknown error')}`);
			}
		},
		[dialog, owner],
	);

	const remove = useCallback(
		async (item: Conversation) => {
			const ok = await dialog.confirm({
				title: 'Delete conversation?',
				message: `“${item.title}” and its messages are deleted from this device. This cannot be undone.`,
				confirmLabel: 'Delete',
				danger: true,
			});
			if (!ok) return;
			try {
				await agenticApi.remove(owner, item.id);
				setList((current) => current.filter((entry) => entry.id !== item.id));
				if (activeRef.current === item.id) startNew();
				toast.success('Conversation deleted.');
			} catch (error) {
				toast.error(`Delete failed: ${errorText(error, 'unknown error')}`);
			}
		},
		[dialog, owner, startNew],
	);

	const filtered = useMemo(() => {
		const needle = search.trim().toLowerCase();
		return needle ? list.filter((entry) => entry.title.toLowerCase().includes(needle)) : list;
	}, [list, search]);

	return {
		list,
		filtered,
		listState,
		listError,
		reload,
		search,
		setSearch,
		activeId,
		activeRef,
		messages,
		setMessages,
		messagesLoading,
		open,
		refreshMessages,
		startNew,
		create,
		rename,
		remove,
	};
}
