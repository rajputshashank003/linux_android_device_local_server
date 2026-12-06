import PdfPreview from '../../../components/PdfPreview/PdfPreview';
import MarkdownText from '../../../components/MarkdownText/MarkdownText';
import Database from '../../Database/Database';
import { Link } from 'react-router-dom';
import AgenticChat from '../../AgenticChat/AgenticChat';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useWorkspaceContext } from '../context';
import { filesApi } from '../../../utils/api_request/files';
import { readStorage, writeStorage } from '../../../utils/storage';
const title: Record<string, string> = {
	files: 'Your files',
	clipboard: 'Shared Clipboard',
	chat: 'Community Chat',
	agent: 'Agent',
	direct: 'Direct Hosting',
	logs: 'Server Logs',
	health: 'Health',
	database: 'Data Explorer',
	agentic: 'Agentic Chat',
	dev: 'Developer Terminal',
};
function ErrorState() {
	const { error, refresh } = useWorkspaceContext();
	return error ? (
		<div className='notice error' role='alert'>
			{error}
			<button className='button' onClick={() => void refresh()}>
				Retry
			</button>
		</div>
	) : null;
}
function FilesPanel() {
	const v = useWorkspaceContext();
	const [files, setFiles] = useState<File[]>([]);
	const [preview, setPreview] = useState<{ name: string; url: string } | null>(null);
	const crumbs = v.path ? v.path.split('/') : [];
	return (
		<>
			<div className='workspace-toolbar'>
				<input aria-label='Search files' value={v.search} onChange={(e) => v.setSearch(e.target.value)} placeholder='Search files' />
				<button
					className='button'
					onClick={() => {
						const name = prompt('Folder name');
						if (name) void v.action('mkdir', { name });
					}}>
					New folder
				</button>
				<label className='button file-picker'>
					Upload
					<input type='file' multiple onChange={(e) => setFiles(Array.from(e.target.files || []))} />
				</label>
				{files.length > 0 && (
					<button
						className='button primary'
						disabled={Boolean(v.uploadProgress)}
						onClick={async () => {
							for (const file of files) {
								try {
									await v.action('upload', { file });
								} catch {
									break;
								}
							}
							setFiles([]);
						}}>
						Upload {files.length} file{files.length === 1 ? '' : 's'}
					</button>
				)}
			</div>
			{v.uploadProgress && (
				<p role='status'>
					Uploading {v.uploadProgress.name}: {Math.round((v.uploadProgress.loaded / Math.max(1, v.uploadProgress.total)) * 100)}%
				</p>
			)}
			<nav className='breadcrumbs' aria-label='Breadcrumbs'>
				<button onClick={() => v.setPath('')}>Shared</button>
				{crumbs.map((part, i) => (
					<span key={`${part}${i}`}>
						{' '}
						/ <button onClick={() => v.setPath(crumbs.slice(0, i + 1).join('/'))}>{part}</button>
					</span>
				))}
			</nav>
			<ErrorState />
			{v.loading ? (
				<p role='status'>Loading files…</p>
			) : (
				<div className='file-list' aria-busy={v.loading}>
					{[...v.items]
						.sort(
							(a, b) => Number(Boolean(b.folder)) - Number(Boolean(a.folder)) || String(a.name || '').localeCompare(String(b.name || '')),
						)
						.map((item) => {
							const name = String(item.name || ''),
								path = String(item.path || ''),
								folder = Boolean(item.folder);
							return (
								<article className='file-entry' key={path}>
									<button
										className='file-name'
										onClick={() => (folder ? v.setPath(path) : setPreview({ name, url: filesApi.previewUrl(path) }))}>
										{folder ? '📁' : '📄'} {name}
									</button>
									<span>
										{folder ? 'Folder' : String(item.size ?? '')} {item.modified ? ` · ${String(item.modified)}` : ''}
									</span>
									<div>
										<a className='button' href={filesApi.downloadUrl(path)}>
											Download
										</a>
										<button
											className='button'
											onClick={() => {
												const next = prompt('Rename to:', name);
												if (next && confirm(`Rename “${name}” to “${next}”?`)) void v.action('rename', { path, name: next });
											}}>
											Rename
										</button>
										<button
											className='button danger'
											onClick={() => {
												if (confirm(`Delete ${folder ? 'folder and everything inside it' : 'file'} “${name}”? This cannot be undone.`))
													void v.action('delete', { path });
											}}>
											Delete
										</button>
									</div>
								</article>
							);
						})}
					{!v.error && !v.items.length && <div className='empty-state'>This folder is empty.</div>}
				</div>
			)}
			{preview && (
				<div className='modal-backdrop' role='presentation' onMouseDown={() => setPreview(null)}>
					<section
						className='preview-dialog'
						role='dialog'
						aria-modal='true'
						aria-label={preview.name}
						onMouseDown={(e) => e.stopPropagation()}>
						<header>
							<strong>{preview.name}</strong>
							<button className='button' onClick={() => setPreview(null)}>
								Close
							</button>
						</header>
						{/\.(png|jpe?g|gif|webp)$/i.test(preview.name) ? (
							<img src={preview.url} alt={preview.name} />
						) : /\.(mp4|webm|ogv)$/i.test(preview.name) ? (
							<video controls src={preview.url} />
						) : /\.(mp3|wav|ogg|m4a)$/i.test(preview.name) ? (
							<audio controls src={preview.url} />
						) : /\.pdf$/i.test(preview.name) ? (
							<PdfPreview url={preview.url} />
						) : (
							<iframe title={`${preview.name} preview`} src={preview.url} />
						)}
					</section>
				</div>
			)}
		</>
	);
}
function ClipboardPanel() {
	const v = useWorkspaceContext();
	return (
		<>
			<textarea
				id='shared-clipboard'
				aria-label='Shared clipboard text'
				rows={14}
				maxLength={32768}
				value={v.clipboard}
				onFocus={() => v.setDirty(true)}
				onChange={(e) => {
					v.setClipboard(e.target.value);
					v.setDirty(true);
				}}
			/>
			<div className='toolbar-row'>
				<span>{new TextEncoder().encode(v.clipboard).length}/32768 bytes</span>
				<button className='button primary' onClick={() => void v.action('clipboard-save')}>
					Save shared clipboard
				</button>
				<button
					className='button'
					onClick={() => {
						v.setDirty(false);
						void v.refresh();
					}}>
					Reload latest
				</button>
				<span role='status'>{v.status}</span>
			</div>
			<ErrorState />
		</>
	);
}
function ChatPanel() {
	const [name, setName] = useState(() => readStorage('myforever-chat-name', 'Guest'));
	const [text, setText] = useState('');
	const [messages, setMessages] = useState<Array<Record<string, string>>>([]);
	const [state, setState] = useState('Disconnected');
	const socket = useRef<WebSocket | null>(null);
	useEffect(() => {
		let retry = 0,
			timer = 0,
			closed = false;
		const connect = () => {
			setState('Connecting');
			const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/chat`);
			socket.current = ws;
			ws.onopen = () => {
				retry = 0;
				setState('Connected');
				ws.send(JSON.stringify({ type: 'join', username: name }));
			};
			ws.onmessage = (e) => {
				try {
					const m = JSON.parse(String(e.data)) as Record<string, unknown>;
					if (m.type === 'init') setMessages(Array.isArray(m.messages) ? (m.messages as Array<Record<string, string>>) : []);
					else if (m.type === 'message') setMessages((old) => [...old, m as Record<string, string>].slice(-60));
					else if (m.type === 'error') setState(String(m.message || 'Chat error'));
				} catch {
					/* clipboard permission is optional */
				}
			};
			ws.onclose = () => {
				if (!closed) {
					setState('Reconnecting');
					timer = window.setTimeout(connect, Math.min(30000, 1000 * 2 ** Math.min(retry++, 5)));
				}
			};
		};
		connect();
		return () => {
			closed = true;
			clearTimeout(timer);
			socket.current?.close(1000, 'navigation');
		};
	}, [name]);
	function send(e: FormEvent) {
		e.preventDefault();
		if (!text.trim()) return;
		socket.current?.send(JSON.stringify({ type: 'message', text }));
		setText('');
	}
	return (
		<>
			<div className='toolbar-row'>
				<label>
					Display name{' '}
					<input
						value={name}
						maxLength={24}
						onChange={(e) => {
							setName(e.target.value);
							writeStorage('myforever-chat-name', e.target.value);
						}}
					/>
				</label>
				<span role='status'>{state}</span>
			</div>
			<div className='chat-log' role='log' aria-live='polite'>
				{messages.map((m, i) => (
					<p key={String(m.id || i)}>
						<strong>{m.name}: </strong>
						{m.text}
					</p>
				))}
			</div>
			<form className='toolbar-row' onSubmit={send}>
				<input aria-label='Message' value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
				<button className='button primary' disabled={state !== 'Connected'}>
					Send
				</button>
			</form>
		</>
	);
}
function AgentPanel() {
	const v = useWorkspaceContext();
	const [question, setQuestion] = useState('');
	const [selected, setSelected] = useState<string[]>([]);
	const result = v.response as Record<string, unknown> | null;
	const files = Array.isArray(result?.files) ? (result.files as Array<Record<string, unknown>>) : [];
	const agent = (result?.agent || {}) as Record<string, unknown>;
	const local = (result?.local || {}) as Record<string, unknown>;
	const [provider, setProvider] = useState('openrouter');
	const [model, setModel] = useState('openrouter/free');
	return (
		<>
			<p role='status'>
				{agent.configured ? 'OpenRouter key ready' : 'OpenRouter key not configured'} ·{' '}
				{local.engineAvailable ? 'Local llama.cpp available' : 'Local AI readiness unavailable'}
			</p>
			<label>
				Provider{' '}
				<select value={provider} onChange={(e) => setProvider(e.target.value)}>
					<option value='openrouter'>OpenRouter</option>
					<option value='local'>Local AI</option>
				</select>
			</label>
			<label>
				Model <input value={model} onChange={(e) => setModel(e.target.value)} />
			</label>
			<div className='select-files'>
				{files.map((f, i) => {
					const p = String(f.path || '');
					return (
						<label key={p || i}>
							<input
								type='checkbox'
								checked={selected.includes(p)}
								onChange={(e) => setSelected(e.target.checked ? [...selected, p] : selected.filter((x) => x !== p))}
							/>
							{String(f.name || p)}
						</label>
					);
				})}
			</div>
			<form
				onSubmit={async (e) => {
					e.preventDefault();
					try {
						const response = await v.action('agent-ask', { question, selected, model, provider });
						v.setResponse({
							...result,
							answer: (response as Record<string, unknown>).answer,
							sources: (response as Record<string, unknown>).sources,
						});
					} catch {
						/* clipboard permission is optional */
					}
				}}>
				<textarea aria-label='Ask the agent' value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={8000} />
				<button className='button primary'>Ask</button>
			</form>
			{typeof result?.answer === 'string' && (
				<article className='answer'>
					<MarkdownText text={result.answer} />
				</article>
			)}
			<details>
				<summary>Local model status and RAG</summary>
				<pre>{JSON.stringify({ local, rag: result?.rag }, null, 2)}</pre>
				<button className='button' onClick={() => void v.refresh()}>
					Refresh models and index
				</button>
			</details>
			<ErrorState />
		</>
	);
}
function GenericPanel() {
	const v = useWorkspaceContext();
	const data = v.response;
	return (
		<>
			<ErrorState />
			{v.loading ? (
				<p role='status'>Loading…</p>
			) : (
				<>
					<div className='toolbar-row'>
						<button className='button' onClick={() => void v.refresh()}>
							Refresh
						</button>
						{v.section === 'direct' && (
							<>
								<button className='button' onClick={() => void v.action('direct-diagnose')}>
									Diagnose
								</button>
								<button
									className='button'
									onClick={() => {
										const hostname = prompt('Type the configured hostname to confirm starting the public reverse proxy:');
										if (hostname) void v.action('direct-start', { confirmHostname: hostname.trim() });
									}}>
									Start
								</button>
								<button className='button' onClick={() => void v.action('direct-stop')}>
									Stop
								</button>
								<button className='button' onClick={() => void v.action('direct-restart')}>
									Restart
								</button>
								<button className='button' onClick={() => void v.action('direct-logs')}>
									View logs
								</button>
							</>
						)}
					</div>
					<pre className='data-view'>{JSON.stringify(data, null, 2)}</pre>
					{v.section === 'agentic' && (
						<form
							className='toolbar-row'
							onSubmit={async (e) => {
								e.preventDefault();
								const input = e.currentTarget.elements.namedItem('question') as HTMLInputElement;
								await v.action('agentic-ask', { question: input.value, provider: 'openrouter', model: '', conversationId: '' });
								input.value = '';
							}}>
							<input name='question' aria-label='Message' maxLength={1800} />
							<button className='button primary'>Send</button>
						</form>
					)}
					{v.section === 'dev' && (
						<div className='notice'>
							The interactive Termux terminal requires the dedicated terminal client; this React migration has not mounted the PTY renderer
							yet. The authenticated legacy route remains available until terminal parity is complete.
						</div>
					)}
				</>
			)}
		</>
	);
}
export default function WorkspacePanel() {
	const v = useWorkspaceContext();
	return (
		<section className='workspace-screen'>
			<header className='screen-heading'>
				<div>
					<p className='eyebrow'>MyForever workspace</p>
					<h1>{title[v.section] || 'Workspace'}</h1>
					<p>Manage your private MyForever workspace.</p>
				</div>
				<button className='button' onClick={() => void v.refresh()} disabled={v.loading}>
					Refresh
				</button>
			</header>
			{!['dev'].includes(v.section) && (
				<nav className='workspace-tabs' aria-label='Workspace sections'>
					{[
						['files', 'Files'],
						['agent', 'Agent'],
						['agentic', 'Agentic Chat'],
						['chat', 'Chat'],
						['clipboard', 'Clipboard'],
						['direct', 'Hosting'],
						['logs', 'Logs'],
						['health', 'Health'],
						['database', 'Data Explorer'],
					].map(([key, label]) => (
						<Link
							key={key}
							to={key === 'files' ? '/admin' : key === 'agentic' ? '/agentic' : `/admin?section=${key}`}
							aria-current={v.section === key ? 'page' : undefined}>
							{label}
						</Link>
					))}
				</nav>
			)}
			{v.section === 'database' ? (
				<Database />
			) : v.section === 'agentic' ? (
				<AgenticChat />
			) : v.section === 'files' ? (
				<FilesPanel />
			) : v.section === 'clipboard' ? (
				<ClipboardPanel />
			) : v.section === 'chat' ? (
				<ChatPanel />
			) : v.section === 'agent' ? (
				<AgentPanel />
			) : (
				<GenericPanel />
			)}
			<p role='status' className='status-message'>
				{v.status}
			</p>
		</section>
	);
}
