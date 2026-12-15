import { useCallback, useEffect, useRef, type FormEvent, type KeyboardEvent } from 'react';
import { ArrowUp, X } from 'lucide-react';
import { useAgenticContext } from '../context';
import { MAX_CHARS } from '../helpers';
import AttachMenu from './AttachMenu';
import ModelPicker from './ModelPicker';

/** Translucent rounded composer: auto-growing textarea, attachment pills, model pill, counter, send. */
export default function Composer(): React.JSX.Element {
	const { draft, setDraft, send, sending, attachments, detach, models } = useAgenticContext();
	const input = useRef<HTMLTextAreaElement>(null);
	const over = draft.length > MAX_CHARS;
	// While the chosen local model loads, Send waits (spinner) and the message stays in the box.
	const model_loading = models.provider === 'local' && (models.readiness.state === 'loading' || models.localModel.pending === 'activate');
	const disabled = Boolean(sending) || model_loading || !draft.trim() || over;

	useEffect(() => {
		const node = input.current;
		if (!node) return;
		node.style.height = 'auto';
		node.style.height = `${Math.min(node.scrollHeight, 240)}px`;
	}, [draft]);

	const onSubmit = useCallback(
		(event: FormEvent) => {
			event.preventDefault();
			if (!disabled) void send();
		},
		[disabled, send],
	);
	const onKeyDown = useCallback(
		(event: KeyboardEvent<HTMLTextAreaElement>) => {
			if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
				event.preventDefault();
				if (!disabled) void send();
			}
		},
		[disabled, send],
	);

	return (
		<form className='agentic-composer' onSubmit={onSubmit} aria-busy={Boolean(sending)}>
			{attachments.length > 0 && (
				<ul className='agentic-attachments' aria-label='Attached files'>
					{attachments.map((file) => (
						<li key={file.path} className='agentic-attachment'>
							<span title={file.path}>{file.name}</span>
							<button type='button' aria-label={`Remove ${file.name}`} onClick={() => detach(file.path)}>
								<X aria-hidden='true' />
							</button>
						</li>
					))}
				</ul>
			)}
			<textarea
				ref={input}
				className='agentic-input'
				aria-label='Message'
				placeholder='Ask anything…'
				rows={1}
				value={draft}
				onChange={(event) => setDraft(event.target.value)}
				onKeyDown={onKeyDown}
			/>
			<div className='agentic-composer-bar'>
				<div className='agentic-composer-tools'>
					<AttachMenu />
					<ModelPicker />
				</div>
				<div className='agentic-composer-send'>
					<span className='agentic-hint mono' aria-hidden='true'>
						↵ send · ⇧↵ newline
					</span>
					<span className='agentic-count mono' data-over={over || undefined} aria-live={over ? 'polite' : 'off'}>
						{draft.length}/{MAX_CHARS}
					</span>
					<button
						type='submit'
						className='agentic-send'
						aria-label={model_loading ? 'Send (waiting for the model to load)' : 'Send'}
						data-tooltip={model_loading ? 'Loading the model…' : undefined}
						aria-busy={model_loading || Boolean(sending)}
						// While the model loads, Send stays focusable so its label and tooltip can say why it waits.
						aria-disabled={model_loading || undefined}
						disabled={disabled && !model_loading}>
						{sending || model_loading ? <span className='spinner' aria-hidden='true' /> : <ArrowUp aria-hidden='true' />}
					</button>
				</div>
			</div>
		</form>
	);
}
