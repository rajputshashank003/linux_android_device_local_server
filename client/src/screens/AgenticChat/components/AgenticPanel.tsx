import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import MarkdownText from '../../../components/MarkdownText/MarkdownText';
import { agentApi } from '../../../utils/api_request/agent';
import { operationsApi } from '../../../utils/api_request/operations';
import { filesApi } from '../../../utils/api_request/files';
import { useAgenticContext } from '../context';
type Conversation = { id: string; title: string; updated_at?: number };
type Message = { role: string; content: string; model?: string };
export default function AgenticPanel() {
	const { owner } = useAgenticContext();
	const [history, setHistory] = useState<Conversation[]>([]),
		[conversationId, setConversationId] = useState(''),
		[messages, setMessages] = useState<Message[]>([]),
		[question, setQuestion] = useState(''),
		[provider, setProvider] = useState('openrouter'),
		[model, setModel] = useState(''),
		[files, setFiles] = useState<Array<Record<string, unknown>>>([]),
		[selected, setSelected] = useState<string[]>([]),
		[status, setStatus] = useState('Loading conversations…'),
		[busy, setBusy] = useState(false),
		[activity, setActivity] = useState<Array<Record<string, unknown>>>([]),
		[local, setLocal] = useState<Record<string, unknown>>({}),
		[models, setModels] = useState<Array<Record<string, unknown>>>([]);
	const generation = useRef(0),
		cursor = useRef(0),
		requestId = useRef('');
	const loadHistory = useCallback(async () => {
		try {
			const data = await operationsApi.conversations(owner);
			setHistory(data.conversations as Conversation[]);
			setStatus('');
		} catch (e) {
			setStatus(e instanceof Error ? e.message : 'Conversation history unavailable.');
		}
	}, [owner]);
	const open = useCallback(
		async (id: string) => {
			const ticket = ++generation.current;
			setConversationId(id);
			setSelected([]);
			setActivity([]);
			cursor.current = 0;
			try {
				const data = await operationsApi.conversation(owner, id);
				if (ticket !== generation.current) return;
				setMessages(Array.isArray(data.messages) ? (data.messages as Message[]) : []);
			} catch (e) {
				if (ticket === generation.current) setStatus(e instanceof Error ? e.message : 'Conversation unavailable.');
			}
		},
		[owner],
	);
	useEffect(() => {
		void loadHistory();
		void agentApi
			.status()
			.then((x) => {
				const models = Array.isArray(x.models) ? (x.models as Array<Record<string, unknown>>) : [];
				setModels(models);
				if (models.length) setModel((current) => current || String(models[0].id));
			})
			.catch(() => {});
		void agentApi
			.localStatus()
			.then((x) => {
				setLocal(x);
				if (Array.isArray(x.models))
					setModels((old) => [...old, ...(x.models as Array<Record<string, unknown>>).map((m) => ({ ...m, provider: 'local' }))]);
			})
			.catch(() => {});
		void agentApi
			.files()
			.then((x) => setFiles(x.items))
			.catch(() => {});
	}, [loadHistory]);
	const refreshActivity = useCallback(async () => {
		if (!conversationId || !requestId.current) return;
		try {
			const r = await operationsApi.activity(owner, conversationId, requestId.current, cursor.current);
			cursor.current = r.cursor;
			setActivity((old) => [...old, ...r.events].slice(-400));
		} catch {
			/* activity is supplementary to the saved conversation */
		}
	}, [owner, conversationId]);
	useEffect(() => {
		if (!busy) return;
		const id = window.setInterval(() => void refreshActivity(), 900);
		return () => window.clearInterval(id);
	}, [busy, refreshActivity]);
	async function newChat() {
		try {
			const item = await operationsApi.createConversation({ owner, title: 'New chat', model });
			await loadHistory();
			await open(String(item.id));
			setMessages([]);
			setStatus('');
		} catch (e) {
			setStatus(e instanceof Error ? e.message : 'Could not create a conversation.');
		}
	}
	async function submit(e: FormEvent) {
		e.preventDefault();
		const text = question.trim();
		if (!text) return;
		if (text.length > 1800) {
			setStatus('Message is limited to 1,800 characters.');
			return;
		}
		if (!model) {
			setStatus('Choose a model before sending.');
			return;
		}
		if (provider === 'local' && (!local.inferenceReady || local.activeModel !== model)) {
			setStatus('The selected local model is not loaded yet. Load it before sending.');
			return;
		}
		if (provider === 'openrouter' && models.length === 0) {
			setStatus('OpenRouter model information is unavailable.');
			return;
		}
		const sendGeneration = generation.current;
		const selectedConversation = conversationId;
		setBusy(true);
		setStatus(provider === 'local' ? 'Sending to local model…' : 'Sending to OpenRouter…');
		let active = conversationId;
		try {
			if (!active) {
				const created = await operationsApi.createConversation({ owner, title: 'New chat', model });
				active = String(created.id);
				setConversationId(active);
				setHistory((old) => [created as Conversation, ...old]);
			}
			const current = await operationsApi.conversation(owner, active);
			if (sendGeneration !== generation.current || (selectedConversation && active !== selectedConversation)) return;
			const prior = Array.isArray(current.messages) ? (current.messages as Message[]) : messages;
			setMessages([...prior, { role: 'user', content: text }]);
			const request = crypto.randomUUID().replaceAll('-', '');
			requestId.current = request;
			cursor.current = 0;
			const result = await operationsApi.agenticAsk({
				owner,
				conversationId: active,
				requestId: request,
				question: text,
				provider,
				model,
				selected,
			});
			if (sendGeneration !== generation.current || (selectedConversation && active !== selectedConversation)) return;
			const latest = await operationsApi.conversation(owner, active);
			if (sendGeneration !== generation.current || (selectedConversation && active !== selectedConversation)) return;
			setMessages(Array.isArray(latest.messages) ? (latest.messages as Message[]) : []);
			setQuestion('');
			setSelected([]);
			setStatus(`Answer ready · ${String(result.model || model)}`);
			await loadHistory();
		} catch (error) {
			if (sendGeneration === generation.current) setStatus(error instanceof Error ? error.message : 'The chat request failed.');
		} finally {
			if (sendGeneration === generation.current) setBusy(false);
		}
	}

	async function localAction(action: string) {
		try {
			setStatus(action === 'models/activate' ? 'Loading model…' : 'Starting model download…');
			await agentApi.localAction(action, { model });
			const result = await agentApi.localStatus(model);
			setLocal(result);
			setStatus('Local model status updated.');
		} catch (e) {
			setStatus(e instanceof Error ? e.message : 'Local model operation failed.');
		}
	}
	const sendUpload = async (file: File) => {
		try {
			await filesApi.upload('', file, () => {});
			setSelected((old) => (old.includes(file.name) ? old : [...old, file.name]));
			setStatus(`${file.name} uploaded to Shared.`);
		} catch (e) {
			setStatus(e instanceof Error ? e.message : 'File upload failed.');
		}
	};
	return (
		<section className='agentic-layout'>
			<aside className='agentic-history'>
				<button className='button primary' onClick={() => void newChat()}>
					New chat
				</button>
				<h2>Conversations</h2>
				{history.map((c) => (
					<div className='history-item' key={c.id}>
						<button className='history-open' onClick={() => void open(c.id)} aria-current={conversationId === c.id ? 'true' : undefined}>
							{c.title}
						</button>
						<button
							className='button'
							aria-label={`Rename ${c.title}`}
							onClick={async () => {
								const title = prompt('Conversation title', c.title);
								if (title?.trim()) {
									await operationsApi.renameConversation({ owner, id: c.id, title: title.trim() });
									await loadHistory();
								}
							}}>
							Rename
						</button>
						<button
							className='button danger'
							aria-label={`Delete ${c.title}`}
							onClick={async () => {
								if (confirm(`Delete “${c.title}”?`)) {
									await operationsApi.deleteConversation({ owner, id: c.id });
									if (conversationId === c.id) {
										setConversationId('');
										setMessages([]);
									}
									await loadHistory();
								}
							}}>
							Delete
						</button>
					</div>
				))}
			</aside>
			<div className='agentic-main'>
				<header className='screen-heading'>
					<div>
						<p className='eyebrow'>Private assistant</p>
						<h1>Agentic Chat</h1>
					</div>
					<div>
						<select aria-label='Provider' value={provider} onChange={(e) => setProvider(e.target.value)}>
							<option value='openrouter'>OpenRouter</option>
							<option value='local'>Local AI</option>
						</select>
						<select aria-label='Model' value={model} onChange={(e) => setModel(e.target.value)}>
							{models.map((m, i) => (
								<option key={`${String(m.provider || provider)}-${String(m.id || i)}`} value={String(m.id)}>
									{String(m.name || m.label || m.id)}
								</option>
							))}
						</select>
						{provider === 'local' && (
							<button
								className='button'
								onClick={() =>
									void localAction(
										local.activeModel === model
											? 'models/unload'
											: models.find((m) => m.id === model)?.installed
												? 'models/activate'
												: 'models/download',
									)
								}>
								{models.find((m) => m.id === model)?.installed ? 'Load model' : 'Install model'}
							</button>
						)}
					</div>
				</header>
				<div className='agentic-messages' role='log' aria-live='polite'>
					{messages.map((m, i) => (
						<article className={`agentic-message ${m.role}`} key={i}>
							<strong>{m.role === 'assistant' ? 'MyForever' : 'You'}</strong>
							<MarkdownText text={m.content} />
						</article>
					))}
					{busy && <p role='status'>Thinking…</p>}
					{!messages.length && !busy && (
						<p className='empty-state'>Start a conversation. Your history is stored in this browser’s conversation owner scope.</p>
					)}
				</div>
				<div className='select-files'>
					{files
						.filter((f) => !f.folder && Boolean(f.indexable || f.vision))
						.slice(0, 300)
						.map((f, i) => {
							const path = String(f.path || '');
							return (
								<label key={path || i}>
									<input
										type='checkbox'
										checked={selected.includes(path)}
										onChange={(e) => setSelected(e.target.checked ? [...selected, path] : selected.filter((p) => p !== path))}
									/>
									{String(f.name || path)}
								</label>
							);
						})}
				</div>
				<form className='agentic-compose' onSubmit={submit}>
					<textarea
						aria-label='Message'
						value={question}
						maxLength={1800}
						onChange={(e) => setQuestion(e.target.value)}
						onKeyDown={(e) => {
							if (e.key === 'Enter' && !e.shiftKey) {
								e.preventDefault();
								e.currentTarget.form?.requestSubmit();
							}
						}}
					/>
					<div className='toolbar-row'>
						<label className='button'>
							Upload to Shared
							<input
								type='file'
								hidden
								onChange={(e) => {
									const f = e.target.files?.[0];
									if (f) void sendUpload(f);
									e.currentTarget.value = '';
								}}
							/>
						</label>
						<span>{selected.length} attached</span>
						<button className='button primary' disabled={busy || !question.trim()}>
							Send
						</button>
					</div>
				</form>
				<details>
					<summary>Activity and device memory</summary>
					<button className='button' onClick={() => void refreshActivity()}>
						Refresh activity
					</button>
					<pre className='data-view'>{JSON.stringify({ status, local, activity }, null, 2)}</pre>
				</details>
				<p role='status'>{status}</p>
			</div>
		</section>
	);
}
