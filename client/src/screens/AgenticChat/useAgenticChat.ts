import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import { useDialog } from '../../components/Dialog/DialogContext';
import { confirm_cloud_context } from '../../components/MentionMenu/confirmCloudContext';
import useMentions from '../../components/MentionMenu/useMentions';
import { agentApi, agenticApi, type AgentFile } from '../../utils/api_request/agent';
import { take_agentic_draft } from '../../utils/agentic_draft';
import { to_mention_requests } from '../../utils/mentions';
import { promptLocalModel, showModelToast } from '../Agent/components/ModelToast';
import { errorText } from '../Agent/helpers';
import useUnmountSignal, { is_abort } from '../Agent/useUnmountSignal';
import { conversationOwner, MAX_ATTACHMENTS, MAX_CHARS, newRequestId } from './helpers';
import useActivity from './useActivity';
import useAgenticModels from './useAgenticModels';
import useConversations from './useConversations';
import useMemoryMetrics from './useMemoryMetrics';

type Sending = { requestId: string; conversationId: string; startedAt: number };
export type SendFailure = { conversationId: string; question: string; message: string };

/** Agentic Chat state: conversations, model choice, composer, live activity and RAM metrics. */
export default function useAgenticChat() {
	const [owner] = useState(conversationOwner);
	const [draft, setDraft] = useState(''),
		[attachments, setAttachments] = useState<AgentFile[]>([]),
		[sending, setSending] = useState<Sending | null>(null),
		[failure, setFailure] = useState<SendFailure | null>(null),
		[sharedFiles, setSharedFiles] = useState<AgentFile[] | null>(null),
		[sidebarOpen, setSidebarOpen] = useState(false),
		[activityOpen, setActivityOpen] = useState(false),
		[memoryOpen, setMemoryOpen] = useState(false),
		[modelOpen, setModelOpen] = useState(false);
	// Synchronous send lock: `sending` is only set after the conversation exists, so a second Enter while the
	// first message creates its conversation would otherwise send (and create a conversation) twice.
	const sendLock = useRef(false);
	const composerInput = useRef<HTMLTextAreaElement>(null);
	const mentions = useMentions({ draft, setDraft, input: composerInput });
	// A prompt started on Home arrives as a draft: it waits in the composer until the user presses Send.
	useEffect(() => {
		const handed = take_agentic_draft().slice(0, MAX_CHARS);
		if (!handed) return;
		setDraft(handed);
		window.requestAnimationFrame(() => {
			const field = composerInput.current;
			field?.focus({ preventScroll: true });
			field?.setSelectionRange(handed.length, handed.length);
		});
	}, []);
	const dialog = useDialog();
	const unmount_signal = useUnmountSignal();
	const conversations = useConversations(owner);
	const models = useAgenticModels();
	const activity = useActivity(owner, conversations.activeId, sending?.startedAt ?? null, sending?.requestId ?? '');
	const memory = useMemoryMetrics(memoryOpen);
	const { activeRef, create, refreshMessages, setMessages, reload } = conversations;
	const { provider, model, current, local, config, localModel } = models;

	const loadSharedFiles = useCallback(async () => {
		try {
			const result = await agentApi.files();
			setSharedFiles((result.items ?? []).filter((file) => !file.folder && (file.indexable || file.vision)));
		} catch (error) {
			setSharedFiles([]);
			toast.error(errorText(error, 'Shared files are unavailable.'));
		}
	}, []);
	const attach = useCallback((file: AgentFile) => {
		setAttachments((currentList) => {
			if (currentList.some((entry) => entry.path === file.path)) return currentList;
			if (currentList.length >= MAX_ATTACHMENTS) {
				toast.error('Attach up to six shared files.');
				return currentList;
			}
			return [...currentList, file];
		});
	}, []);
	const detach = useCallback((path: string) => setAttachments((currentList) => currentList.filter((entry) => entry.path !== path)), []);

	/** Legacy readiness checks; returns true when the message can go out. */
	const canSend = useCallback((): boolean => {
		if (!model) {
			showModelToast('Choose a model before sending.');
			return false;
		}
		if (provider === 'local' && !(local?.inferenceReady && local.activeModel === model)) {
			promptLocalModel(current, local, { activate: localModel.activate, download: localModel.download });
			return false;
		}
		if (provider === 'openrouter' && !config?.configured) {
			showModelToast('OpenRouter is not configured yet. Set it up in Agent before sending.');
			return false;
		}
		return true;
	}, [model, provider, local, current, localModel.activate, localModel.download, config]);

	const send = useCallback(
		async (text?: string) => {
			const question = (text ?? draft).trim();
			if (!question || sending) return;
			if (question.length > MAX_CHARS) {
				toast.error(`Messages are limited to ${MAX_CHARS.toLocaleString()} characters.`);
				return;
			}
			if (sendLock.current || !canSend()) return;
			sendLock.current = true;
			const picked = mentions.picked;
			if (provider === 'openrouter' && picked.length) {
				// Clipboard text leaves this device with OpenRouter: show what matches and ask first.
				let accepted = false;
				try {
					accepted = await confirm_cloud_context(dialog.confirm, picked, question);
				} catch (error) {
					toast.error(errorText(error, 'Could not check the mentioned clipboard entries.'));
				}
				if (!accepted) {
					sendLock.current = false;
					return;
				}
			}
			setFailure(null);
			let conversationId = activeRef.current;
			try {
				if (!conversationId) conversationId = await create(model);
			} catch (error) {
				sendLock.current = false;
				toast.error(errorText(error, 'Could not create a conversation.'));
				return;
			}
			const requestId = newRequestId();
			const selected = attachments.map((file) => file.path);
			setSending({ requestId, conversationId, startedAt: Date.now() });
			setDraft('');
			setAttachments([]);
			mentions.clear();
			setMessages((list) => [...list, { role: 'user', content: question, created_at: Date.now() / 1000 }]);
			try {
				await agenticApi.ask(
					{
						owner,
						conversationId,
						requestId,
						question,
						provider,
						model,
						selected,
						...(picked.length ? { mentions: to_mention_requests(picked) } : {}),
					},
					unmount_signal(),
				);
				await refreshMessages(conversationId).catch(() => undefined);
			} catch (error) {
				// The page closed: the server still finishes and saves the answer in the conversation.
				if (is_abort(error)) return;
				if (activeRef.current === conversationId) {
					setFailure({ conversationId, question, message: errorText(error, 'The chat request failed.') });
					setDraft((value) => value || question);
					setAttachments((value) => (value.length ? value : attachments));
					mentions.restore(picked);
					await refreshMessages(conversationId).catch(() => undefined);
				} else toast.error(errorText(error, 'The chat request failed.'));
			} finally {
				sendLock.current = false;
				setSending(null);
				void reload();
			}
		},
		[
			draft,
			sending,
			canSend,
			mentions,
			dialog,
			activeRef,
			create,
			model,
			attachments,
			setMessages,
			owner,
			provider,
			refreshMessages,
			reload,
			unmount_signal,
		],
	);

	const newChat = useCallback(() => {
		conversations.startNew();
		setFailure(null);
		setSidebarOpen(false);
	}, [conversations]);
	const openConversation = useCallback(
		(id: string) => {
			setFailure(null);
			setSidebarOpen(false);
			void conversations.open(id);
		},
		[conversations],
	);

	const busyHere = Boolean(sending && sending.conversationId === conversations.activeId);
	const ui = useMemo(
		() => ({ sidebarOpen, setSidebarOpen, activityOpen, setActivityOpen, memoryOpen, setMemoryOpen, modelOpen, setModelOpen }),
		[sidebarOpen, activityOpen, memoryOpen, modelOpen],
	);

	return {
		owner,
		conversations,
		models,
		activity,
		memory,
		draft,
		setDraft,
		composerInput,
		mentions,
		attachments,
		attach,
		detach,
		sharedFiles,
		loadSharedFiles,
		sending,
		busyHere,
		failure,
		send,
		newChat,
		openConversation,
		ui,
	};
}
