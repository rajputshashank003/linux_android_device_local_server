import { useCallback, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { toast } from 'react-hot-toast';
import MarkdownText from '../../../components/MarkdownText/MarkdownText';
import type { ConversationMessage } from '../../../utils/api_request/agent';
import { clockTime } from '../helpers';

/** One message: user bubbles on the right, assistant answers on the left with markdown, sources and copy. */
export default function Message({ message }: { message: ConversationMessage }): React.JSX.Element {
	const [copied, setCopied] = useState(false);
	const copy = useCallback(async () => {
		try {
			await navigator.clipboard.writeText(message.content);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 1200);
		} catch {
			toast.error('Clipboard access is unavailable.');
		}
	}, [message.content]);
	const time = clockTime(message.created_at);
	if (message.role === 'user')
		return (
			<div className='agentic-message is-user'>
				<p className='agentic-bubble'>{message.content}</p>
				{time && <time className='agentic-meta'>{time}</time>}
			</div>
		);
	const sources = message.metadata?.sources ?? [];
	return (
		<article className='agentic-message is-assistant'>
			<MarkdownText text={message.content} headingLevel={3} className='agentic-markdown' />
			{sources.length > 0 && (
				<ul className='agentic-sources' aria-label='Sources'>
					{sources.map((source, index) => (
						<li key={`${source.path ?? source.name}-${index}`}>{source.name || source.path}</li>
					))}
				</ul>
			)}
			<div className='agentic-meta'>
				{time && <time>{time}</time>}
				{message.model && <span>{message.model}</span>}
				<button type='button' className='icon-button ghost sm' aria-label={copied ? 'Copied' : 'Copy message'} onClick={() => void copy()}>
					{copied ? <Check aria-hidden='true' /> : <Copy aria-hidden='true' />}
				</button>
			</div>
		</article>
	);
}
