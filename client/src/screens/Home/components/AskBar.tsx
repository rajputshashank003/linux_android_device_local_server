import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowUp, Sparkles } from 'lucide-react';
import { useShellNavigation } from '../../../components/AppShell/ShellNavigation';
import { stash_agentic_draft } from '../../../utils/agentic_draft';
import { is_lite } from '../../../utils/lite_mode';

/** Starters that fill the bar (never sent on their own): the user finishes the sentence. */
export const ASK_STARTERS = [
	{ label: 'Explain an error', prompt: 'Explain this error and how to fix it: ' },
	{ label: 'Write a command', prompt: 'Write a shell command that ' },
	{ label: 'Summarize notes', prompt: 'Summarize these notes in five bullet points: ' },
	{ label: 'Plan my day', prompt: 'Help me plan my day. Here is what I need to do: ' },
] as const;

const PLACEHOLDERS = ['Ask anything…', 'Draft a reply to…', 'Find the bug in…', 'Turn these notes into…'];
const ROTATE_MS = 3600;

const calm = (): boolean => is_lite() || (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);

/**
 * The agentic entry point on Home: type a request and it opens in Agentic Chat as a draft (kept out of the URL,
 * see utils/agentic_draft). Nothing is sent from here, so the model choice and the cloud-context preview still apply.
 */
export default function AskBar(): React.JSX.Element {
	const navigate = useShellNavigation();
	const input = useRef<HTMLInputElement>(null);
	const [text, setText] = useState('');
	const [hint, setHint] = useState(0);
	const [focused, setFocused] = useState(false);
	const idle = !text && !focused;
	useEffect(() => {
		if (!idle || calm()) return undefined;
		const timer = window.setInterval(() => setHint((value) => (value + 1) % PLACEHOLDERS.length), ROTATE_MS);
		return () => window.clearInterval(timer);
	}, [idle]);
	const open = (event: React.FormEvent) => {
		event.preventDefault();
		const prompt = text.trim();
		if (!prompt) {
			input.current?.focus();
			return;
		}
		stash_agentic_draft(prompt);
		if (navigate) navigate('/agentic');
		else window.location.assign('/agentic');
	};
	// After a starter fills the bar, the caret goes to the end as soon as React has written the text, before the
	// next keystroke can land (moving it a frame later put a fast typist's first letter at the end).
	const caret_to_end = useRef(false);
	useLayoutEffect(() => {
		if (!caret_to_end.current) return;
		caret_to_end.current = false;
		input.current?.setSelectionRange(text.length, text.length);
	}, [text]);
	const start = (prompt: string) => {
		caret_to_end.current = true;
		setText(prompt);
		input.current?.focus();
	};
	return (
		<div className='home-ask'>
			<form className='home-ask-bar' aria-label='Ask YouNode' onSubmit={open} data-active={focused || Boolean(text) || undefined}>
				<Sparkles className='home-ask-spark' aria-hidden='true' />
				<label className='sr-only' htmlFor='home-ask-input'>
					Ask the agent
				</label>
				<input
					ref={input}
					id='home-ask-input'
					className='home-ask-input bare-input'
					type='text'
					enterKeyHint='go'
					autoComplete='off'
					maxLength={1800}
					value={text}
					onChange={(event) => setText(event.target.value)}
					onFocus={() => setFocused(true)}
					onBlur={() => setFocused(false)}
				/>
				{/* Drawn over the empty field so it can cross-fade; the input's own placeholder would just jump. */}
				{!text && (
					<span key={hint} className='home-ask-placeholder' aria-hidden='true'>
						{PLACEHOLDERS[hint]}
					</span>
				)}
				<button
					type='submit'
					className='home-ask-send'
					aria-label='Open in Agentic Chat'
					data-tooltip='Open in Agentic Chat'
					data-empty={!text.trim() || undefined}>
					<ArrowUp aria-hidden='true' />
				</button>
			</form>
			<ul className='home-starters' aria-label='Prompt starters'>
				{ASK_STARTERS.map(({ label, prompt }) => (
					<li key={label}>
						<button type='button' className='home-starter' onClick={() => start(prompt)}>
							{label}
						</button>
					</li>
				))}
			</ul>
			<p className='home-ask-note'>Opens as a draft in Agentic Chat. Nothing is sent until you press Send.</p>
		</div>
	);
}
