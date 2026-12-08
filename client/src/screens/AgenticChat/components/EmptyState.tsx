import type { ReactNode } from 'react';
import { Sparkles } from 'lucide-react';
import { useAgenticContext } from '../context';
import { SUGGESTIONS } from '../helpers';

/** Centered greeting with the composer and three suggestion chips. */
export default function EmptyState({ children }: { children: ReactNode }): React.JSX.Element {
	const { setDraft, sending } = useAgenticContext();
	return (
		<div className='agentic-empty'>
			<div className='agentic-empty-glow' aria-hidden='true' />
			<p className='eyebrow agentic-empty-eyebrow'>
				<Sparkles aria-hidden='true' />
				Private assistant
			</p>
			<h2 className='agentic-greeting'>What’s on your mind?</h2>
			<p className='agentic-empty-hint'>Start a conversation. Chats are saved on this device for this browser.</p>
			<div className='agentic-empty-composer'>{children}</div>
			<div className='agentic-suggestions' role='group' aria-label='Suggestions'>
				{SUGGESTIONS.map((text) => (
					<button key={text} type='button' className='agentic-suggestion' disabled={Boolean(sending)} onClick={() => setDraft(text)}>
						{text}
					</button>
				))}
			</div>
		</div>
	);
}
