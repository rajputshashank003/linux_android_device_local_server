import { useState, type FormEvent } from 'react';
import MarkdownText from '../../../components/MarkdownText/MarkdownText';
import { useAgentContext } from '../context';
export default function AgentPanel(): React.JSX.Element {
	const v = useAgentContext();
	const [ragOpen, setRagOpen] = useState(false),
		[ragSelected, setRagSelected] = useState<string[]>([]);
	const docs = Array.isArray(v.rag.documents) ? (v.rag.documents as Array<Record<string, unknown>>) : [];
	const job = (v.rag.job || {}) as Record<string, unknown>;
	const selectedModel = v.models.find((item) => item.id === v.model);
	const onSubmit = async (event: FormEvent) => {
		event.preventDefault();
		await v.ask();
	};
	return (
		<section className='agent-panel'>
			<header className='screen-heading'>
				<div>
					<p className='eyebrow'>File-aware assistant</p>
					<h2>Agent</h2>
				</div>
				<button className='button' onClick={() => void v.refresh()} disabled={v.loading}>
					Refresh
				</button>
			</header>
			<p role='status'>
				{v.loading ? 'Checking model setup…' : v.configured ? 'OpenRouter key ready' : 'OpenRouter key not configured'} ·{' '}
				{v.local.engineAvailable ? 'Local llama.cpp available' : 'Local AI readiness unavailable'}
			</p>
			{v.loading ? (
				<p role='status'>Loading files and model configuration…</p>
			) : (
				<>
					<div className='toolbar-row'>
						<label>
							Provider{' '}
							<select
								aria-label='Agent provider'
								value={v.provider}
								onChange={(e) => v.setProvider(e.target.value as 'openrouter' | 'local')}>
								<option value='openrouter'>OpenRouter</option>
								<option value='local'>Local AI</option>
							</select>
						</label>
						<label>
							Model{' '}
							<select aria-label='Agent model' value={v.model} onChange={(e) => v.setModel(e.target.value)}>
								{v.models
									.filter((item) => item.provider === v.provider)
									.map((item) => (
										<option key={String(item.id)} value={String(item.id)}>
											{String(item.label || item.name || item.id)}
										</option>
									))}
							</select>
						</label>
						{v.provider === 'local' && (
							<button
								className='button'
								disabled={
									Boolean((v.local.download as Record<string, unknown> | undefined)?.running) ||
									(selectedModel?.installed
										? !v.local.engineAvailable ||
											v.local.availableMemoryMb == null ||
											Number(v.local.availableMemoryMb) < Number(v.local.minimumMemoryMbToLoad || Number.POSITIVE_INFINITY)
										: !v.local.downloadSpaceOk)
								}
								onClick={() =>
									void v.localAction(
										v.local.activeModel === v.model ? 'models/unload' : selectedModel?.installed ? 'models/activate' : 'models/download',
									)
								}>
								{selectedModel?.installed ? (v.local.activeModel === v.model ? 'Unload model' : 'Load model') : 'Download model'}
							</button>
						)}
						<button className='button' onClick={() => void v.optimize()}>
							Optimize memory
						</button>
						{v.provider === 'local' && (
							<>
								<button className='button' disabled={!v.local.loaded} onClick={() => void v.localAction('models/unload')}>
									Unload model
								</button>
								<button
									className='button'
									disabled={!selectedModel?.installed}
									onClick={() => {
										if (confirm(`Delete ${v.model}? This removes only that model file.`))
											void v.localAction('models/delete', { model: v.model, confirm: v.model });
									}}>
									Delete model
								</button>
								<button className='button' onClick={() => void v.showLocalLogs()}>
									View local logs
								</button>
							</>
						)}
					</div>
					{!v.configured && v.provider === 'openrouter' && (
						<p className='notice'>Configure the provider key on the server to use OpenRouter. The key is not stored in this browser.</p>
					)}
					{v.provider === 'local' && !v.local.inferenceReady && (
						<p className='notice'>
							The selected local model is not loaded yet. Install or load an available model to enable local answers.
						</p>
					)}
					{v.provider === 'local' && (
						<p className='agent-runtime-status'>
							Available memory: {v.local.availableMemoryMb == null ? 'unavailable' : `${String(v.local.availableMemoryMb)} MiB`} /{' '}
							{String(v.local.totalMemoryMb || '?')} MiB · CPU {String(v.local.cpuArchitecture || 'unavailable')} · storage{' '}
							{v.local.diskFreeMb == null ? 'unavailable' : `${String(v.local.diskFreeMb)} MiB free`}
							{v.local.memoryPressure ? ' · Memory pressure; inference paused.' : ''}
						</p>
					)}
					{v.optimization && (
						<p className='agent-runtime-status' role='status'>
							{String(v.optimization.message || 'Memory optimization completed.')} Available RAM:{' '}
							{String((v.optimization.before as Record<string, unknown> | undefined)?.availableMemoryMb ?? 'unavailable')} →{' '}
							{String((v.optimization.after as Record<string, unknown> | undefined)?.availableMemoryMb ?? 'unavailable')} MiB. Model files
							are preserved.
						</p>
					)}
					{v.provider === 'local' && Boolean((v.local.download as Record<string, unknown> | undefined)?.running) && (
						<progress
							aria-label='Local model download progress'
							max={100}
							value={Math.floor(
								(100 * Number((v.local.download as Record<string, unknown>).received || 0)) /
									Math.max(1, Number((v.local.download as Record<string, unknown>).total || 1)),
							)}
						/>
					)}
					<label>
						Filter files and tags <input aria-label='Filter agent files' value={v.filter} onChange={(e) => v.setFilter(e.target.value)} />
					</label>
					<div className='select-files' aria-label='Agent files'>
						{v.filteredFiles.map((file) => {
							const path = file.path;
							const usable = !file.folder && Boolean(file.indexable || file.vision);
							return (
								<div className='agent-file' key={path}>
									<label>
										<input
											type='checkbox'
											disabled={!usable}
											checked={v.selected.includes(path)}
											onChange={(e) => v.toggleFile(file, e.target.checked)}
										/>
										{file.folder ? 'Folder · ' : ''}
										{file.name} <span className='agent-file-path'>{path}</span>
									</label>
									{Boolean(file.vision) && <small>Image · OpenRouter vision model · max 5 MiB</small>}
									{!file.folder && (
										<button className='button' onClick={() => void v.saveTags(file)}>
											Tags
										</button>
									)}
									{(/\.pdf$/i.test(file.name) || /\.pdf$/i.test(path)) && (
										<button className='button' onClick={() => void v.summarize(path)}>
											Summarize PDF
										</button>
									)}
								</div>
							);
						})}
						{!v.filteredFiles.length && <p className='empty-state'>No matching files.</p>}
						{v.files.length > 250 && <p role='status'>Showing the first 250 files. Filter to find more.</p>}
					</div>
					<form onSubmit={(event) => void onSubmit(event)}>
						<label htmlFor='agent-question'>Ask the agent</label>
						<textarea
							id='agent-question'
							aria-label='Ask the agent'
							maxLength={8000}
							value={v.question}
							onChange={(e) => v.setQuestion(e.target.value)}
						/>
						<div className='toolbar-row'>
							<span>
								{v.selected.length}/6 files selected ·{' '}
								{v.selected.filter((path) => v.files.find((file) => file.path === path)?.vision).length}/3 images
							</span>
							<button className='button primary' disabled={v.busy || !v.question.trim()}>
								{v.busy ? 'Working…' : 'Ask'}
							</button>
						</div>
					</form>
					{v.answer && (
						<article className='answer'>
							<MarkdownText text={v.answer} />
							{v.sources.length > 0 && (
								<details>
									<summary>Sources ({v.sources.length})</summary>
									<ul>
										{v.sources.map((source, index) => (
											<li key={index}>{String(source.path || source.name || 'Source')}</li>
										))}
									</ul>
								</details>
							)}
						</article>
					)}
					<details open={ragOpen} onToggle={(e) => setRagOpen(e.currentTarget.open)}>
						<summary>Local document index (RAG)</summary>
						<p>
							{job.running
								? `Indexing ${String(job.done || 0)}/${String(job.total || 0)} · ${String(job.current || 'working')}`
								: String(job.error || 'Index supported files locally for retrieval.')}
						</p>
						{v.files
							.filter((file) => !file.folder && Boolean(file.indexable))
							.slice(0, 300)
							.map((file) => (
								<label className='rag-file' key={file.path}>
									<input
										type='checkbox'
										checked={ragSelected.includes(file.path)}
										onChange={(e) =>
											setRagSelected(e.target.checked ? [...ragSelected, file.path] : ragSelected.filter((path) => path !== file.path))
										}
									/>
									{file.name} · {file.path}
								</label>
							))}
						<div className='toolbar-row'>
							<button className='button primary' disabled={Boolean(job.running)} onClick={() => void v.startIndex(ragSelected)}>
								Index selected
							</button>
							{docs.map((doc, index) => (
								<button
									className='button danger'
									key={String(doc.path || index)}
									onClick={() => void v.removeIndex(String(doc.path || ''))}>
									Remove {String(doc.name || doc.path)}
								</button>
							))}
						</div>
					</details>
				</>
			)}
			<p role='status'>{v.status}</p>
		</section>
	);
}
