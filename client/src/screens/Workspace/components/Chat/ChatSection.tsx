import { useEffect, useRef, useState } from 'react';
import { LogOut, MessagesSquare, SendHorizontal } from 'lucide-react';
import { CHAT_MAX_TEXT, clockTime, initialsOf, toneOf } from '../../helpers/text';
import useChat from '../../hooks/useChat';

const STATUS_LABEL = { idle: 'Offline', connecting: 'Connecting…', connected: 'Connected', reconnecting: 'Reconnecting…' };

/** Community chat over /ws/chat with join/leave, presence, history and timestamps. */
export default function ChatSection(): React.JSX.Element {
	const chat = useChat();
	const [draft, setDraft] = useState('');
	const log = useRef<HTMLOListElement>(null);
	const pinned = useRef(true);
	useEffect(() => {
		const node = log.current;
		if (node && pinned.current) node.scrollTop = node.scrollHeight;
	}, [chat.messages]);
	const onScroll = () => {
		const node = log.current;
		if (node) pinned.current = node.scrollHeight - node.scrollTop - node.clientHeight < 40;
	};
	const send = () => {
		if (chat.send(draft)) {
			setDraft('');
			pinned.current = true;
		}
	};
	const keys = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
		if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
			event.preventDefault();
			send();
		}
	};
	if (!chat.joinedName)
		return (
			<form
				className='ws-chat-join card'
				onSubmit={(event) => {
					event.preventDefault();
					chat.join();
				}}>
				<MessagesSquare aria-hidden='true' />
				<h2>Community chat</h2>
				<p className='muted'>Chat with everyone on this server. Messages are kept in memory only.</p>
				<label className='field'>
					<span>Display name</span>
					<input
						className='input'
						value={chat.draftName}
						maxLength={24}
						placeholder='e.g. Alex'
						onChange={(event) => chat.setDraftName(event.target.value)}
					/>
				</label>
				{chat.error && (
					<small className='ws-over' role='alert'>
						{chat.error}
					</small>
				)}
				<button className='button primary' type='submit'>
					Join chat
				</button>
			</form>
		);
	return (
		<section className='ws-chat card' aria-label='Community chat'>
			<header className='card-header'>
				<div className='ws-chat-title'>
					<h2>Community chat</h2>
					<span className={`badge ${chat.status === 'connected' ? 'success' : 'warning'}`}>{STATUS_LABEL[chat.status]}</span>
					{chat.online !== null && <span className='ws-small muted'>{chat.online} online</span>}
				</div>
				<button className='button sm ghost' type='button' onClick={chat.leave}>
					<LogOut aria-hidden='true' /> Leave
				</button>
			</header>
			<ol className='ws-chat-log' ref={log} onScroll={onScroll} aria-live='polite'>
				{!chat.messages.length && <li className='ws-chat-empty'>No messages yet. Say hi 👋</li>}
				{chat.messages.map((message) => {
					const mine = message.name === chat.joinedName;
					return (
						<li key={message.id} className={mine ? 'ws-msg is-mine' : 'ws-msg'}>
							<span className={`ws-avatar tone-${toneOf(message.name)}`} aria-hidden='true'>
								{initialsOf(message.name)}
							</span>
							<div className='ws-msg-body'>
								<div className='ws-msg-meta'>
									<strong>{mine ? 'You' : message.name}</strong>
									<time dateTime={message.time}>{clockTime(message.time)}</time>
								</div>
								<p>{message.text}</p>
							</div>
						</li>
					);
				})}
			</ol>
			{chat.error && (
				<p className='ws-over ws-small ws-chat-error' role='alert'>
					{chat.error}
				</p>
			)}
			<div className='ws-composer'>
				<textarea
					aria-label='Message'
					rows={1}
					maxLength={CHAT_MAX_TEXT}
					placeholder={`Message as ${chat.joinedName}`}
					value={draft}
					onChange={(event) => setDraft(event.target.value)}
					onKeyDown={keys}
				/>
				<div className='ws-composer-foot'>
					<span className='ws-hints mono'>
						<kbd className='kbd'>↵</kbd> send · <kbd className='kbd'>⇧↵</kbd> newline
					</span>
					<span className='ws-small muted'>
						{draft.length}/{CHAT_MAX_TEXT}
					</span>
					<button
						className='icon-button accent-icon'
						type='button'
						aria-label='Send message'
						onClick={send}
						disabled={!draft.trim() || chat.status !== 'connected'}>
						<SendHorizontal aria-hidden='true' />
					</button>
				</div>
			</div>
		</section>
	);
}
