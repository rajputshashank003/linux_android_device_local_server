import { useMemo } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { useAgenticContext } from '../context';
import { groupConversations } from '../helpers';
import ConversationItem from './ConversationItem';

/** Conversation history: search, New chat, Today / Yesterday / Earlier groups. A drawer on small screens. */
export default function Sidebar(): React.JSX.Element {
	const { conversations, newChat, ui } = useAgenticContext();
	const groups = useMemo(() => groupConversations(conversations.filtered), [conversations.filtered]);
	return (
		<>
			{ui.sidebarOpen && <div className='agentic-scrim' aria-hidden='true' onClick={() => ui.setSidebarOpen(false)} />}
			<aside className='agentic-sidebar' data-open={ui.sidebarOpen || undefined} aria-label='Conversations'>
				<div className='agentic-sidebar-head'>
					<button type='button' className='button primary agentic-new' onClick={newChat}>
						<Plus aria-hidden='true' />
						New chat
					</button>
					<button
						type='button'
						className='icon-button ghost sm agentic-drawer-close'
						aria-label='Close history'
						onClick={() => ui.setSidebarOpen(false)}>
						<X aria-hidden='true' />
					</button>
				</div>
				<label className='agentic-search'>
					<Search aria-hidden='true' />
					<span className='sr-only'>Search conversations</span>
					<input
						type='search'
						className='input'
						placeholder='Search chats'
						value={conversations.search}
						onChange={(event) => conversations.setSearch(event.target.value)}
					/>
				</label>
				<nav className='agentic-history' aria-label='Saved conversations'>
					{conversations.listState === 'loading' &&
						[0, 1, 2, 3].map((key) => <div key={key} className='skeleton agentic-history-skeleton' />)}
					{conversations.listState === 'error' && (
						<div className='notice error'>
							<span>{conversations.listError}</span>
							<button type='button' className='button sm' onClick={() => void conversations.reload()}>
								Retry
							</button>
						</div>
					)}
					{conversations.listState === 'ready' && !groups.length && (
						<p className='agentic-history-empty'>{conversations.search ? 'No chats match your search.' : 'No saved conversations yet.'}</p>
					)}
					{groups.map((group) => (
						<section key={group.label} className='agentic-group'>
							<h2 className='agentic-group-label'>{group.label}</h2>
							<ul>
								{group.items.map((item) => (
									<ConversationItem key={item.id} item={item} />
								))}
							</ul>
						</section>
					))}
				</nav>
				<p className='agentic-sidebar-foot'>Chats are saved on this device for this browser.</p>
			</aside>
		</>
	);
}
