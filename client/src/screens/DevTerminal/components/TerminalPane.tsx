import { ArrowDown, Plus } from 'lucide-react';
import { DevTerminalContext, useTerminalPageContext } from '../context';
import useDevTerminal from '../useDevTerminal';
import type { PaneId } from '../useSessions';
import TerminalNotice from './TerminalNotice';
import Toolbar from './Toolbar';

/**
 * One terminal pane: header (Toolbar), connection notices and the xterm canvas, with its own session, socket and
 * xterm (useDevTerminal). Pointer or keyboard focus anywhere in the pane makes it the active pane.
 */
export default function TerminalPane({ pane }: { pane: PaneId }): React.JSX.Element {
	const value = useDevTerminal(pane);
	const { split, activePane, setActivePane } = useTerminalPageContext();
	const { rootRef, hostRef, xterm, sessions, theme, socket } = value;
	const { phase } = sessions;
	// Why the connection dropped, shown on the canvas (phones have no hover for the badge's tooltip). It floats over
	// the terminal, so it never changes the terminal's size.
	const reconnecting = (socket.status === 'reconnecting' || socket.status === 'offline') && socket.message;
	const showCanvas = phase === 'ready' || phase === 'loading';
	const noSession = phase === 'ready' && !sessions.activeId && sessions.action === '';
	const themeVars = { '--term-bg': theme.palette.background, '--term-fg': theme.palette.foreground } as React.CSSProperties;
	const activate = () => {
		if (activePane !== pane) setActivePane(pane);
	};
	// A press on the card's padding (outside xterm's own element) still puts the cursor in this terminal.
	const focusTerminal = (event: React.PointerEvent<HTMLDivElement>) => {
		if (event.target === event.currentTarget) window.requestAnimationFrame(xterm.focus);
	};
	const label = split ? `Terminal ${pane === 'primary' ? 1 : 2}` : 'Terminal';
	return (
		<DevTerminalContext.Provider value={value}>
			<section
				ref={rootRef}
				className='term-root'
				aria-label={label}
				data-pane={pane}
				data-active={split && activePane === pane ? 'true' : undefined}
				data-term-dark={theme.dark}
				onPointerDownCapture={activate}
				onFocusCapture={activate}>
				<Toolbar />
				<TerminalNotice />
				{xterm.error && (
					<div className='notice error' role='alert'>
						<span>{xterm.error}</span>
						<button type='button' className='button sm' onClick={() => window.location.reload()}>
							Reload
						</button>
					</div>
				)}
				<div className='term-card' style={themeVars} hidden={!showCanvas} onPointerDown={focusTerminal}>
					<div ref={hostRef} className='term-host' />
					{(phase === 'loading' || !xterm.ready) && !xterm.error && <div className='term-loading skeleton' aria-label='Loading terminal' />}
					{noSession && (
						<div className='term-overlay'>
							<strong>No shell running</strong>
							<p>Start a Termux shell to use the terminal.</p>
							<button
								type='button'
								className='button accent sm'
								onClick={() => void sessions.create()}
								disabled={Boolean(sessions.service?.memoryPressure)}>
								<Plus size={14} aria-hidden='true' /> New session
							</button>
						</div>
					)}
					{reconnecting && (
						<div className='term-reconnect' role='status'>
							{socket.message}
						</div>
					)}
					{xterm.scrolledUp && (
						<button type='button' className='term-latest' onClick={xterm.scrollToBottom}>
							<ArrowDown size={14} aria-hidden='true' /> Latest
						</button>
					)}
				</div>
			</section>
		</DevTerminalContext.Provider>
	);
}
