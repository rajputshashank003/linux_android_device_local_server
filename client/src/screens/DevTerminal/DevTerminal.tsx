import { ArrowDown, Plus, RefreshCw, TerminalSquare } from 'lucide-react';
import { DevTerminalContext } from './context';
import ExtraKeys from './components/ExtraKeys';
import SettingsDialog from './components/SettingsDialog';
import TerminalNotice from './components/TerminalNotice';
import Toolbar from './components/Toolbar';
import useDevTerminal from './useDevTerminal';
import './DevTerminal.css';

/** Browser terminal for the Termux PTY sessions served by dev_terminal.py. */
export default function DevTerminal(): React.JSX.Element {
	const value = useDevTerminal();
	const { rootRef, hostRef, xterm, sessions, theme, extraKeysVisible, settingsOpen } = value;
	const { phase } = sessions;
	const showCanvas = phase === 'ready' || phase === 'loading';
	const noSession = phase === 'ready' && !sessions.activeId && sessions.action === '';
	const themeVars = { '--term-bg': theme.palette.background, '--term-fg': theme.palette.foreground } as React.CSSProperties;
	return (
		<DevTerminalContext.Provider value={value}>
			<section ref={rootRef} className='term-root' aria-label='Terminal' data-term-dark={theme.dark}>
				<h1 className='term-sr-only'>Terminal</h1>
				<Toolbar />
				<TerminalNotice />
				{phase === 'unavailable' && (
					<div className='empty-state term-empty card'>
						<TerminalSquare size={22} aria-hidden='true' />
						<strong>Shell unavailable</strong>
						<p>The Termux shell is not available on this server. The terminal works when MyFile runs inside Termux.</p>
						<button type='button' className='button sm' onClick={() => void sessions.init()}>
							<RefreshCw size={14} aria-hidden='true' /> Check again
						</button>
					</div>
				)}
				{phase === 'error' && (
					<div className='notice error' role='alert'>
						<span>{sessions.loadError}</span>
						<button type='button' className='button sm' onClick={() => void sessions.init()}>
							Retry
						</button>
					</div>
				)}
				{xterm.error && (
					<div className='notice error' role='alert'>
						<span>{xterm.error}</span>
						<button type='button' className='button sm' onClick={() => window.location.reload()}>
							Reload
						</button>
					</div>
				)}
				<div className='term-card' style={themeVars} hidden={!showCanvas}>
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
					{xterm.scrolledUp && (
						<button type='button' className='term-latest' onClick={xterm.scrollToBottom}>
							<ArrowDown size={14} aria-hidden='true' /> Latest
						</button>
					)}
				</div>
				{extraKeysVisible && showCanvas && <ExtraKeys />}
			</section>
			{settingsOpen && <SettingsDialog />}
		</DevTerminalContext.Provider>
	);
}
