import { Fragment } from 'react';
import { useTerminalPageContext } from '../context';
import { EXTRA_KEY_GROUPS } from '../helpers';

/** Keeps the soft keyboard open: a tap on a key must not move focus out of the terminal. */
const keepFocus = (event: React.PointerEvent) => event.preventDefault();

/** Termux-style extra-keys row for the active pane; CTRL/ALT are sticky and apply to the next key. */
export default function ExtraKeys(): React.JSX.Element {
	const { pressKey, modifiers } = useTerminalPageContext();
	return (
		<div className='term-keys' role='toolbar' aria-label='Extra keys'>
			{EXTRA_KEY_GROUPS.map((group, index) => (
				<Fragment key={group[0].id}>
					{index > 0 && <span className='term-keys-divider' aria-hidden='true' />}
					{group.map((key) => (
						<button
							key={key.id}
							type='button'
							className='kbd term-key'
							aria-label={key.aria}
							aria-pressed={key.kind === 'modifier' ? modifiers[key.id] : undefined}
							onPointerDown={keepFocus}
							onClick={() => pressKey(key)}>
							{key.label}
						</button>
					))}
				</Fragment>
			))}
		</div>
	);
}
