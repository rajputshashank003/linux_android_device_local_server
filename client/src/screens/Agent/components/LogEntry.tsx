import MarkdownText from '../../../components/MarkdownText/MarkdownText';
import type { AgentLogEntry } from '../context';

const time = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

/** One row of the Agent running log: question, answer (markdown + sources) or error. */
export default function LogEntry({ entry }: { entry: AgentLogEntry }): React.JSX.Element {
	if (entry.kind === 'user')
		return (
			<div className='agent-entry agent-entry-user'>
				<p className='agent-bubble'>{entry.text}</p>
				<time className='agent-entry-meta'>{time(entry.at)}</time>
			</div>
		);
	if (entry.kind === 'error')
		return (
			<div className='agent-entry agent-entry-error' role='alert'>
				<p>{entry.text}</p>
			</div>
		);
	return (
		<article className='agent-entry agent-entry-answer'>
			<MarkdownText text={entry.text} headingLevel={3} />
			{entry.sources && entry.sources.length > 0 && (
				<ul className='agent-sources' aria-label='Sources'>
					{entry.sources.map((source, index) => (
						<li key={`${source.kind ?? 'file'}-${source.id ?? source.path ?? source.name}-${index}`} className='agent-chip'>
							{source.kind === 'clipboard' ? `Clipboard: ${source.name}` : source.name || source.path}
						</li>
					))}
				</ul>
			)}
			<p className='agent-entry-meta'>
				<time>{time(entry.at)}</time>
				{entry.meta ? ` · ${entry.meta}` : ''}
			</p>
		</article>
	);
}
