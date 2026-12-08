import { useEffect, useRef } from 'react';
import { useAgenticContext } from '../context';
import Message from './Message';

/** Conversation transcript with a thinking row and an inline Retry for failed sends. */
export default function MessageList(): React.JSX.Element {
	const { conversations, busyHere, failure, send, activity } = useAgenticContext();
	const scroller = useRef<HTMLDivElement>(null);
	const showFailure = failure && failure.conversationId === conversations.activeId;
	useEffect(() => {
		const node = scroller.current;
		if (node) node.scrollTop = node.scrollHeight;
	}, [conversations.messages.length, busyHere, showFailure]);
	return (
		<div ref={scroller} className='agentic-scroll'>
			<div className='agentic-messages' role='log' aria-label='Messages' aria-live='polite' aria-busy={conversations.messagesLoading}>
				{conversations.messagesLoading &&
					[0, 1].map((key) => <div key={key} className={`skeleton agentic-message-skeleton${key ? ' is-right' : ''}`} />)}
				{conversations.messages.map((message, index) => (
					<Message key={message.id ?? `local-${index}`} message={message} />
				))}
				{busyHere && (
					<div className='agentic-thinking' role='status'>
						<span className='agentic-thinking-dots' aria-hidden='true'>
							<i />
							<i />
							<i />
						</span>
						{activity.current?.message ?? 'Thinking'}…{activity.elapsed !== null && <span className='mono'>{activity.elapsed}s</span>}
					</div>
				)}
				{showFailure && (
					<div className='agentic-error' role='alert'>
						<p>{failure.message}</p>
						<button type='button' className='button sm' onClick={() => void send(failure.question)}>
							Retry
						</button>
					</div>
				)}
			</div>
		</div>
	);
}
