import { AgenticContext, useAgenticContext } from './context';
import useAgenticChat from './useAgenticChat';
import ActivityPanel from './components/ActivityPanel';
import ChatHeader from './components/ChatHeader';
import Composer from './components/Composer';
import EmptyState from './components/EmptyState';
import MemoryPanel from './components/MemoryPanel';
import ModelPanel from './components/ModelPanel';
import MessageList from './components/MessageList';
import Sidebar from './components/Sidebar';
import './AgenticChat.css';

function AgenticLayout(): React.JSX.Element {
	const { conversations, busyHere, failure, ui } = useAgenticContext();
	const empty = !conversations.messages.length && !busyHere && !conversations.messagesLoading && !failure;
	return (
		<div className='agentic-page'>
			<h1 className='sr-only'>Agentic Chat</h1>
			<Sidebar />
			<section className={empty ? 'agentic-main is-empty' : 'agentic-main'} aria-label='Chat'>
				<ChatHeader />
				{ui.modelOpen && <ModelPanel />}
				{ui.memoryOpen && <MemoryPanel />}
				{empty ? (
					<>
						<EmptyState>
							<Composer />
						</EmptyState>
						{ui.activityOpen && <ActivityPanel />}
					</>
				) : (
					<>
						<MessageList />
						{ui.activityOpen && <ActivityPanel />}
						<Composer />
					</>
				)}
			</section>
		</div>
	);
}

/** `/agentic`: full-page private assistant with saved conversations. */
export default function AgenticChat(): React.JSX.Element {
	const value = useAgenticChat();
	return (
		<AgenticContext.Provider value={value}>
			<AgenticLayout />
		</AgenticContext.Provider>
	);
}
