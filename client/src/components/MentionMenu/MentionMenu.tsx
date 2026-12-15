import { useCallback, type MouseEvent } from 'react';
import { ClipboardList, Folder, Pin, Inbox } from 'lucide-react';
import type { ContextMention } from '../../utils/mentions';
import type { MentionsApi } from './useMentions';
import './MentionMenu.css';

const ICONS = { all: ClipboardList, pinned: Pin, unfiled: Inbox, folder: Folder };

type Props = { mentions: MentionsApi; id: string; cloud?: boolean };

/** Suggestion list shown above a composer while "@word" is typed. Mouse down keeps the textarea focused. */
export default function MentionMenu({ mentions, id, cloud = false }: Props): React.JSX.Element | null {
	const { open, options, active, select, set_active, folders_error, folders_loading } = mentions;

	const keep_focus = useCallback((event: MouseEvent) => event.preventDefault(), []);
	const on_click = useCallback(
		(event: MouseEvent<HTMLLIElement>) => {
			const index = Number(event.currentTarget.dataset.index);
			if (options[index]) select(options[index]);
		},
		[options, select],
	);
	const on_hover = useCallback((event: MouseEvent<HTMLLIElement>) => set_active(Number(event.currentTarget.dataset.index)), [set_active]);

	if (!open) return null;
	return (
		<div className='mention-menu' onMouseDown={keep_focus}>
			<p className='mention-menu-head'>Add context</p>
			{options.length ? (
				<ul id={id} role='listbox' aria-label='Context sources'>
					{options.map((option: ContextMention, index) => {
						const Icon = ICONS[option.scope];
						return (
							<li
								key={`${option.scope}-${option.folderId ?? ''}`}
								id={`${id}-${index}`}
								role='option'
								aria-selected={index === active}
								data-index={index}
								onClick={on_click}
								onMouseEnter={on_hover}>
								<Icon aria-hidden='true' />
								<span>{option.label}</span>
							</li>
						);
					})}
				</ul>
			) : (
				<p className='mention-menu-empty'>No matching sources</p>
			)}
			{folders_loading && (
				<p className='mention-menu-note' role='status'>
					Loading clipboard folders…
				</p>
			)}
			{folders_error && <p className='mention-menu-note'>Clipboard folders could not be loaded.</p>}
			<p className='mention-menu-note'>
				{cloud
					? 'Matching clipboard text is sent to OpenRouter after you confirm. Secret-looking text is hidden.'
					: 'Matching clipboard text stays on this device.'}
			</p>
		</div>
	);
}
