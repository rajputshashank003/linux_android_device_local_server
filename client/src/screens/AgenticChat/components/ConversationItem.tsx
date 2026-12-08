import { useCallback, useEffect, useRef, useState } from 'react';
import { MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import type { Conversation } from '../../../utils/api_request/agent';
import { formatRelative } from '../../../utils/format';
import { useAgenticContext } from '../context';

/** One saved conversation with a ⋯ menu for rename / delete. */
export default function ConversationItem({ item }: { item: Conversation }): React.JSX.Element {
	const { conversations, openConversation } = useAgenticContext();
	const [menuOpen, setMenuOpen] = useState(false);
	const wrap = useRef<HTMLLIElement>(null);
	const trigger = useRef<HTMLButtonElement>(null);
	const active = conversations.activeId === item.id;

	useEffect(() => {
		if (!menuOpen) return;
		const close = (event: MouseEvent | KeyboardEvent) => {
			if (event instanceof KeyboardEvent) {
				if (event.key !== 'Escape') return;
				setMenuOpen(false);
				trigger.current?.focus();
			} else if (!wrap.current?.contains(event.target as Node)) setMenuOpen(false);
		};
		document.addEventListener('mousedown', close);
		document.addEventListener('keydown', close);
		return () => {
			document.removeEventListener('mousedown', close);
			document.removeEventListener('keydown', close);
		};
	}, [menuOpen]);

	const onRename = useCallback(() => {
		setMenuOpen(false);
		void conversations.rename(item);
	}, [conversations, item]);
	const onDelete = useCallback(() => {
		setMenuOpen(false);
		void conversations.remove(item);
	}, [conversations, item]);

	return (
		<li ref={wrap} className='agentic-history-row' data-active={active || undefined}>
			<button
				type='button'
				className='agentic-history-open'
				aria-current={active ? 'page' : undefined}
				onClick={() => openConversation(item.id)}>
				<span className='agentic-history-title'>{item.title}</span>
				<time className='agentic-history-date'>{formatRelative(item.updated_at ?? item.created_at)}</time>
			</button>
			<button
				ref={trigger}
				type='button'
				className='icon-button ghost sm agentic-history-more'
				aria-label={`Options for ${item.title}`}
				aria-haspopup='menu'
				aria-expanded={menuOpen}
				onClick={() => setMenuOpen((open) => !open)}>
				<MoreHorizontal aria-hidden='true' />
			</button>
			{menuOpen && (
				<div className='agentic-menu' role='menu'>
					<button type='button' role='menuitem' onClick={onRename}>
						<Pencil aria-hidden='true' />
						Rename
					</button>
					<button type='button' role='menuitem' className='is-danger' onClick={onDelete}>
						<Trash2 aria-hidden='true' />
						Delete
					</button>
				</div>
			)}
		</li>
	);
}
