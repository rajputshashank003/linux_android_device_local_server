import { RefreshCw, TerminalSquare } from 'lucide-react';
import SplitPane from '../../components/SplitPane';
import { TerminalPageContext } from './context';
import ExtraKeys from './components/ExtraKeys';
import SettingsDialog from './components/SettingsDialog';
import TerminalPane from './components/TerminalPane';
import useTerminalPage, { MIN_PANE_PX, SPLIT_RATIO_KEY } from './useTerminalPage';
import './DevTerminal.css';

/**
 * Browser terminal for the Termux PTY sessions served by dev_terminal.py: one pane, or two side by side
 * (stacked behind a pane switcher on narrow screens), each with its own shell, xterm and socket.
 */
export default function DevTerminal(): React.JSX.Element {
	const page = useTerminalPage();
	const { sessions, split, narrow, activePane } = page;
	const { phase } = sessions;
	const retry = () => void sessions.init();
	return (
		<TerminalPageContext.Provider value={page}>
			<div ref={page.pageRef} className='term-page' data-split={split ? 'true' : undefined} data-phase={phase}>
				<h1 className='term-sr-only'>Terminal</h1>
				{sessions.service?.memoryPressure && (
					<div className='notice warning term-page-notice' role='status'>
						<span>Available memory is below the 128 MiB safety threshold, so new shells are paused. Existing shells keep running.</span>
					</div>
				)}
				{phase === 'unavailable' && (
					<div className='empty-state term-empty card'>
						<TerminalSquare size={22} aria-hidden='true' />
						<strong>Shell unavailable</strong>
						<p>The Termux shell is not available on this server. The terminal works when YouNode runs inside Termux.</p>
						<button type='button' className='button sm' onClick={retry}>
							<RefreshCw size={14} aria-hidden='true' /> Check again
						</button>
					</div>
				)}
				{phase === 'error' && (
					<div className='notice error term-page-notice' role='alert'>
						<span>{sessions.loadError}</span>
						<button type='button' className='button sm' onClick={retry}>
							Retry
						</button>
					</div>
				)}
				<SplitPane
					className='term-split'
					orientation='horizontal'
					label='Resize terminals'
					storageKey={SPLIT_RATIO_KEY}
					minFirst={MIN_PANE_PX}
					minSecond={MIN_PANE_PX}
					rootProps={{ 'data-show': narrow && split ? activePane : undefined }}
					first={<TerminalPane pane='primary' />}
					second={split ? <TerminalPane pane='secondary' /> : null}
				/>
				{page.extraKeysVisible && (phase === 'ready' || phase === 'loading') && <ExtraKeys />}
			</div>
			{page.settingsOpen && <SettingsDialog />}
		</TerminalPageContext.Provider>
	);
}
