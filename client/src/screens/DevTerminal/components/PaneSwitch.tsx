import { useTerminalPageContext } from '../context';
import type { PaneId } from '../useSessions';

const PANES: Array<{ id: PaneId; label: string; aria: string }> = [
	{ id: 'primary', label: '1', aria: 'Show terminal 1' },
	{ id: 'secondary', label: '2', aria: 'Show terminal 2' },
];

/**
 * Narrow screens show one pane at a time (both stay connected); this segmented control switches between them.
 * Two stacked terminals would leave each only a few rows once the soft keyboard is open.
 */
export default function PaneSwitch(): React.JSX.Element {
	const { activePane, focusPane } = useTerminalPageContext();
	return (
		<div className='term-pane-switch' role='group' aria-label='Terminal panes'>
			{PANES.map(({ id, label, aria }) => (
				<button
					key={id}
					type='button'
					className='term-pane-switch-item'
					aria-label={aria}
					aria-pressed={activePane === id}
					onClick={() => focusPane(id)}>
					{label}
				</button>
			))}
		</div>
	);
}
