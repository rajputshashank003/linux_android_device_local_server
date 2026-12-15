import { useCallback, useEffect, useRef, type FormEvent, type KeyboardEvent } from 'react';
import { ArrowUp, Eraser } from 'lucide-react';
import MentionChips from '../../../components/MentionMenu/MentionChips';
import MentionMenu from '../../../components/MentionMenu/MentionMenu';
import { useAgentContext } from '../context';
import { PDF_TASKS } from '../helpers';
import LogEntry from './LogEntry';

/** Ask panel: running conversation log, thinking row, composer and local PDF tools. */
export default function AskPanel(): React.JSX.Element {
	const { asking, provider, config, loading, features, localModel } = useAgentContext();
	const logRef = useRef<HTMLDivElement>(null);
	const model_loading = provider === 'local' && localModel.pending === 'activate';
	const blocked = loading || model_loading || (provider === 'openrouter' && !config);
	const canAsk = !blocked && !asking.thinking && Boolean(asking.question.trim());

	useEffect(() => {
		const node = logRef.current;
		if (node) node.scrollTop = node.scrollHeight;
	}, [asking.log.length, asking.thinking]);

	const onSubmit = useCallback(
		(event: FormEvent) => {
			event.preventDefault();
			void asking.ask();
		},
		[asking],
	);
	const onKeyDown = useCallback(
		(event: KeyboardEvent<HTMLTextAreaElement>) => {
			if (asking.mentions.on_key_down(event)) return;
			if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
				event.preventDefault();
				if (canAsk) void asking.ask();
			}
		},
		[asking, canAsk],
	);

	return (
		<section className='agent-card agent-ask' aria-labelledby='agent-ask-title'>
			<header className='agent-card-head'>
				<div>
					<p className='eyebrow'>Ask</p>
					<h2 id='agent-ask-title'>Ask about your files</h2>
				</div>
				{asking.log.length > 0 && (
					<button type='button' className='button ghost sm' onClick={asking.clearLog} disabled={Boolean(asking.thinking)}>
						<Eraser aria-hidden='true' />
						Clear
					</button>
				)}
			</header>
			<div ref={logRef} className='agent-log' role='log' aria-label='Agent conversation' aria-live='polite'>
				{!asking.log.length && !asking.thinking && (
					<div className='agent-welcome'>
						<strong>Ask a question about your shared files</strong>
						<p>Select up to six files on the left as context, or ask without files to search indexed documents.</p>
					</div>
				)}
				{asking.log.map((entry) => (
					<LogEntry key={entry.id} entry={entry} />
				))}
				{asking.thinking && (
					<div className='agent-thinking' role='status'>
						<span className='agent-thinking-dots' aria-hidden='true'>
							<i />
							<i />
							<i />
						</span>
						{asking.thinking}…
					</div>
				)}
			</div>
			{provider === 'local' && features.localAI && asking.pdfs.length > 0 && (
				<div className='agent-pdf-tools' role='group' aria-label='Summarize PDF'>
					{asking.pdfs.length > 1 && (
						<select
							className='select'
							aria-label='PDF to summarize'
							value={asking.pdfTarget}
							onChange={(event) => asking.setPdfTarget(event.target.value)}>
							<option value=''>Choose a PDF…</option>
							{asking.pdfs.map((file) => (
								<option key={file.path} value={file.path}>
									{file.name}
								</option>
							))}
						</select>
					)}
					<select
						className='select'
						aria-label='Summary type'
						value={asking.pdfTask}
						onChange={(event) => asking.setPdfTask(event.target.value)}>
						{PDF_TASKS.map((task) => (
							<option key={task.value} value={task.value}>
								{task.label}
							</option>
						))}
					</select>
					<button type='button' className='button sm' disabled={Boolean(asking.thinking)} onClick={() => void asking.summarize()}>
						Summarize PDF
					</button>
				</div>
			)}
			<form className='agent-composer' onSubmit={onSubmit}>
				<MentionMenu mentions={asking.mentions} id='agent-mention-menu' cloud={provider === 'openrouter'} />
				<MentionChips mentions={asking.mentions} disabled={Boolean(asking.thinking)} />
				<textarea
					ref={asking.composerInput}
					className='agent-composer-input'
					aria-label='Ask the agent'
					placeholder='Ask something about your files… Type @ for clipboard'
					rows={2}
					value={asking.question}
					aria-autocomplete='list'
					aria-expanded={asking.mentions.open}
					aria-controls={asking.mentions.open ? 'agent-mention-menu' : undefined}
					aria-activedescendant={
						asking.mentions.open && asking.mentions.options.length ? `agent-mention-menu-${asking.mentions.active}` : undefined
					}
					onChange={asking.mentions.on_change}
					onSelect={asking.mentions.on_select_caret}
					onBlur={asking.mentions.close}
					onKeyDown={onKeyDown}
				/>
				<div className='agent-composer-foot'>
					<span className='agent-hint mono'>↵ ask · ⇧↵ newline</span>
					<button type='submit' className='button primary sm' disabled={!canAsk} aria-busy={model_loading}>
						{model_loading ? <span className='spinner' aria-hidden='true' /> : <ArrowUp aria-hidden='true' />}
						{model_loading ? 'Loading model…' : 'Ask'}
					</button>
				</div>
			</form>
		</section>
	);
}
