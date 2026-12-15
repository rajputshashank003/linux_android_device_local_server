import {
	ClipboardPaste,
	Columns2,
	Copy,
	Eraser,
	Maximize2,
	Minimize2,
	Power,
	RotateCcw,
	Settings2,
	X,
	type LucideIcon,
} from 'lucide-react';
import { useDevTerminalContext, useTerminalPageContext } from '../context';
import { CONNECTION_BADGES, shortenCwd } from '../helpers';
import OverflowMenu from './OverflowMenu';
import PaneSwitch from './PaneSwitch';
import SessionTabs from './SessionTabs';

export type ToolbarAction = {
	id: string;
	label: string;
	icon: LucideIcon;
	onClick: () => void;
	disabled?: boolean;
	danger?: boolean;
	/** Kept visible on narrow screens instead of moving into the overflow menu. */
	pinned?: boolean;
};

/** Pane header: session tabs, cwd, connection badge and this pane's actions (including split / close pane). */
export default function Toolbar(): React.JSX.Element {
	const { pane, sessions, socket, xterm, clipboard, fullscreen, setSettingsOpen } = useDevTerminalContext();
	const { split, canSplit, narrow, toggleSplit, closeSplit } = useTerminalPageContext();
	const paneAction: ToolbarAction | null =
		pane === 'secondary'
			? { id: 'close-pane', label: 'Close this pane', icon: X, onClick: closeSplit, pinned: true }
			: canSplit
				? { id: 'split', label: split ? 'Close split view' : 'Split terminal', icon: Columns2, onClick: toggleSplit, pinned: true }
				: null;
	const active = sessions.sessions.find((item) => item.id === sessions.activeId);
	const cwd = shortenCwd(socket.live?.cwd ?? active?.cwd);
	const badge = CONNECTION_BADGES[socket.status] ?? CONNECTION_BADGES.idle;
	const noSession = !sessions.activeId || Boolean(sessions.action);
	const actions: ToolbarAction[] = [
		{ id: 'clear', label: 'Clear screen', icon: Eraser, onClick: xterm.clear, disabled: !xterm.ready },
		{ id: 'copy', label: 'Copy selection', icon: Copy, onClick: () => void clipboard.copy(), disabled: !xterm.ready },
		{ id: 'paste', label: 'Paste', icon: ClipboardPaste, onClick: () => void clipboard.pasteText(null), disabled: noSession, pinned: true },
		{ id: 'settings', label: 'Terminal settings', icon: Settings2, onClick: () => setSettingsOpen(true), pinned: true },
		...(fullscreen.supported
			? [
					{
						id: 'fullscreen',
						label: fullscreen.active ? 'Exit fullscreen' : 'Fullscreen',
						icon: fullscreen.active ? Minimize2 : Maximize2,
						onClick: () => void fullscreen.toggle(),
					},
				]
			: []),
		{ id: 'restart', label: 'Restart shell', icon: RotateCcw, onClick: () => void sessions.restart(), disabled: noSession },
		{ id: 'terminate', label: 'End session', icon: Power, onClick: () => void sessions.terminate(), disabled: noSession, danger: true },
		...(paneAction ? [paneAction] : []),
	];
	return (
		<div className='term-toolbar'>
			{split && narrow && <PaneSwitch />}
			<SessionTabs />
			<div className='term-toolbar-end'>
				{cwd && (
					<span className='term-cwd mono' title={socket.live?.cwd ?? active?.cwd ?? ''}>
						{cwd}
					</span>
				)}
				<span className={`badge ${badge.tone} term-badge`} role='status' title={socket.message || badge.label}>
					{badge.label}
				</span>
				<div className='term-actions' role='toolbar' aria-label='Terminal actions'>
					{actions.map(({ id, label, icon: Icon, onClick, disabled, danger, pinned }) => (
						<button
							key={id}
							type='button'
							className={`icon-button ghost sm term-action${danger ? ' danger' : ''}${pinned ? ' pinned' : ''}`}
							aria-label={label}
							data-tooltip={label}
							disabled={disabled}
							onClick={onClick}>
							<Icon size={16} aria-hidden='true' />
						</button>
					))}
					<OverflowMenu actions={actions.filter((item) => !item.pinned)} />
				</div>
			</div>
		</div>
	);
}
