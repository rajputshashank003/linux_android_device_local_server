import { ClipboardPaste, Copy, Eraser, Maximize2, Minimize2, Power, RotateCcw, Settings2, type LucideIcon } from 'lucide-react';
import { useDevTerminalContext } from '../context';
import { CONNECTION_BADGES, shortenCwd } from '../helpers';
import OverflowMenu from './OverflowMenu';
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

/** Session tabs, cwd, connection badge and the terminal actions. */
export default function Toolbar(): React.JSX.Element {
	const { sessions, socket, xterm, clipboard, fullscreen, setSettingsOpen } = useDevTerminalContext();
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
	];
	return (
		<div className='term-toolbar'>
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
							title={label}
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
