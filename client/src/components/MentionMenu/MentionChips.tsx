import { useCallback, type MouseEvent } from 'react';
import { AtSign, X } from 'lucide-react';
import { mention_key } from '../../utils/mentions';
import type { MentionsApi } from './useMentions';

/** Picked "@" sources above a composer, each removable. */
export default function MentionChips({
	mentions,
	disabled = false,
}: {
	mentions: MentionsApi;
	disabled?: boolean;
}): React.JSX.Element | null {
	const { picked, remove } = mentions;
	const on_remove = useCallback((event: MouseEvent<HTMLButtonElement>) => remove(event.currentTarget.dataset.key ?? ''), [remove]);
	if (!picked.length) return null;
	return (
		<ul className='mention-chips' aria-label='Added context'>
			{picked.map((mention) => (
				<li key={mention_key(mention)} className='mention-chip'>
					<AtSign aria-hidden='true' />
					<span>{mention.label}</span>
					<button
						type='button'
						data-key={mention_key(mention)}
						aria-label={`Remove ${mention.label}`}
						onClick={on_remove}
						disabled={disabled}>
						<X aria-hidden='true' />
					</button>
				</li>
			))}
		</ul>
	);
}
