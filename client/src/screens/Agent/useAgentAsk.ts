import { useCallback, useMemo, useRef, useState } from 'react';
import { useDialog } from '../../components/Dialog/DialogContext';
import { confirm_cloud_context } from '../../components/MentionMenu/confirmCloudContext';
import useMentions from '../../components/MentionMenu/useMentions';
import { agentApi, type AgentConfig, type AgentFile, type AgentProvider, type LocalStatus } from '../../utils/api_request/agent';
import { promptLocalModel } from './components/ModelToast';
import type { AgentLogEntry } from './context';
import { errorText, isLocalReady, isPdf, MAX_SELECTED_FILES, MAX_SELECTED_IMAGES, PDF_TASKS, type AgentModel } from './helpers';
import type { LocalModelApi } from './useLocalModel';
import { to_mention_requests } from '../../utils/mentions';
import useUnmountSignal, { is_abort } from './useUnmountSignal';

type Options = {
	provider: AgentProvider;
	model: string;
	models: AgentModel[];
	config: AgentConfig | null;
	local: LocalStatus | null;
	chosenFiles: AgentFile[];
	localModel: LocalModelApi;
};

const NOT_CONFIGURED =
	'OpenRouter API key is not configured. Run bash ~/configure_openrouter.sh in Termux and enter the key at the hidden prompt.';

/** Running Q&A log for the Agent section (legacy askAgent / askLocalQuestion / summarizeSelectedPdf). */
export default function useAgentAsk({ provider, model, models, config, local, chosenFiles, localModel }: Options) {
	const [log, setLog] = useState<AgentLogEntry[]>([]),
		[question, setQuestion] = useState(''),
		[thinking, setThinking] = useState<string | null>(null),
		[pdfTarget, setPdfTarget] = useState(''),
		[pdfTask, setPdfTask] = useState<string>(PDF_TASKS[0].value);
	const nextId = useRef(0),
		history = useRef<Array<{ role: string; content: string }>>([]),
		composerInput = useRef<HTMLTextAreaElement>(null),
		sendLock = useRef(false);
	const mentions = useMentions({ draft: question, setDraft: setQuestion, input: composerInput });
	const dialog = useDialog();
	const unmount_signal = useUnmountSignal();
	const { activate, download } = localModel;

	const push = useCallback((entry: Omit<AgentLogEntry, 'id' | 'at'>) => {
		setLog((current) => [...current, { ...entry, id: ++nextId.current, at: Date.now() }]);
	}, []);
	const spec = models.find((entry) => entry.id === model && entry.provider === provider);
	const pdfs = useMemo(() => chosenFiles.filter(isPdf), [chosenFiles]);
	const target = pdfs.length === 1 ? pdfs[0] : pdfs.find((file) => file.path === pdfTarget);

	/** Returns a blocking message for the local provider, after offering the fixing action in a toast. */
	const localBlocker = useCallback((): string | null => {
		if (isLocalReady(local, model)) return null;
		return promptLocalModel(spec, local, { activate, download });
	}, [local, model, spec, activate, download]);

	const ask = useCallback(async () => {
		const text = question.trim();
		if (!text || thinking) return;
		const images = chosenFiles.filter((file) => file.vision);
		const selected = chosenFiles.map((file) => file.path);
		let problem: string | null = null;
		if (selected.length > MAX_SELECTED_FILES) problem = 'Select up to six files.';
		else if (images.length > MAX_SELECTED_IMAGES) problem = 'Select up to three images per question.';
		else if (provider === 'local' && images.length)
			problem = 'Local AI is text-only; deselect images or choose OpenRouter vision explicitly.';
		else if (provider === 'openrouter' && !config?.configured) problem = NOT_CONFIGURED;
		else if (!model) problem = 'Choose a model before asking.';
		if (problem) {
			push({ kind: 'error', text: problem });
			return;
		}
		if (provider === 'local' && localBlocker()) return;
		if (sendLock.current) return;
		const picked = mentions.picked;
		if (provider === 'openrouter' && picked.length) {
			// Clipboard text leaves this device with OpenRouter: show what matches and ask first.
			sendLock.current = true;
			let accepted = false;
			try {
				accepted = await confirm_cloud_context(dialog.confirm, picked, text);
			} catch (error) {
				push({ kind: 'error', text: errorText(error, 'Could not check the mentioned clipboard entries.') });
			} finally {
				sendLock.current = false;
			}
			if (!accepted) return;
		}
		const mentionRequests = picked.length ? { mentions: to_mention_requests(picked) } : {};
		push({ kind: 'user', text: picked.length ? `${text}\n\n@ ${picked.map((item) => item.label).join(', ')}` : text });
		setQuestion('');
		mentions.clear();
		setThinking(
			provider === 'local'
				? selected.length
					? 'Reading files locally'
					: 'Thinking on this device'
				: images.length
					? 'Analyzing selected images'
					: selected.length
						? 'Reading selected files'
						: 'Thinking',
		);
		try {
			if (provider === 'local') {
				const result = await agentApi.localChat(
					{
						question: text,
						selected,
						history: history.current.slice(-4),
						model,
						...mentionRequests,
					},
					unmount_signal(),
				);
				const answer = String(result.answer ?? '');
				history.current = [...history.current, { role: 'user', content: text }, { role: 'assistant', content: answer }].slice(-4);
				push({ kind: 'answer', text: answer, sources: result.sources ?? [], meta: spec?.label ?? 'Local model' });
			} else {
				const result = await agentApi.ask({ question: text, model, selected, ...mentionRequests }, unmount_signal());
				const warnings = result.indexWarnings?.length ? result.indexWarnings.join(' ') : '';
				push({
					kind: 'answer',
					text: String(result.answer ?? ''),
					sources: result.sources ?? [],
					meta: [spec?.label ?? model, warnings].filter(Boolean).join(' · '),
				});
			}
		} catch (error) {
			if (is_abort(error)) return;
			push({ kind: 'error', text: errorText(error, 'Agent request failed.') });
			setQuestion((current) => current || text);
			mentions.restore(picked);
		} finally {
			setThinking(null);
		}
	}, [question, thinking, chosenFiles, provider, config, model, push, localBlocker, spec, mentions, dialog, unmount_signal]);

	const summarize = useCallback(async () => {
		if (thinking) return;
		if (!pdfs.length) {
			push({ kind: 'error', text: 'Select a PDF before summarizing.' });
			return;
		}
		if (!target) {
			push({ kind: 'error', text: 'Choose which selected PDF to summarize.' });
			return;
		}
		if (localBlocker()) return;
		const task = PDF_TASKS.find((entry) => entry.value === pdfTask) ?? PDF_TASKS[0];
		push({ kind: 'user', text: `${task.label} of ${target.name}` });
		setThinking('Summarizing PDF on this device');
		try {
			const result = await agentApi.summarize({ path: target.path, task: task.value }, unmount_signal());
			push({
				kind: 'answer',
				text: String(result.answer ?? ''),
				sources: result.sources ?? [],
				meta: result.chunks != null ? `Local PDF summary · ${result.chunks} chunk(s)` : 'Local PDF summary',
			});
		} catch (error) {
			if (is_abort(error)) return;
			push({ kind: 'error', text: errorText(error, 'PDF summary failed.') });
		} finally {
			setThinking(null);
		}
	}, [thinking, pdfs, target, localBlocker, pdfTask, push, unmount_signal]);

	const clearLog = useCallback(() => {
		setLog([]);
		history.current = [];
	}, []);

	return {
		log,
		question,
		setQuestion,
		composerInput,
		mentions,
		thinking,
		ask,
		summarize,
		clearLog,
		pdfs,
		pdfTarget: target?.path ?? pdfTarget,
		setPdfTarget,
		pdfTask,
		setPdfTask,
	};
}
