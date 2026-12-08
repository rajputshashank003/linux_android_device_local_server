import { Download, Eraser, RefreshCw, Search } from 'lucide-react';
import { LOG_LEVELS, type LogLevel } from '../logHelpers';
import type { LogsValue } from '../useLogs';

type LogToolbarProps = {
	logs: LogsValue;
	onDownload: () => void;
};

const LEVEL_LABEL: Record<LogLevel | 'all', string> = { all: 'All', error: 'Errors', warn: 'Warnings', info: 'Info', debug: 'Debug' };

export default function LogToolbar({ logs, onDownload }: LogToolbarProps): React.JSX.Element {
	const levels: Array<LogLevel | 'all'> = ['all', ...LOG_LEVELS];
	return (
		<div className='sys-toolbar'>
			<div className='pill-tabs sys-level-pills' role='group' aria-label='Filter by level'>
				{levels.map((level) => (
					<button key={level} type='button' aria-pressed={logs.level === level} onClick={() => logs.setLevel(level)}>
						{LEVEL_LABEL[level]}
						<span className='sys-count'>{logs.counts[level] ?? 0}</span>
					</button>
				))}
			</div>
			<label className='sys-search'>
				<Search size={14} aria-hidden='true' />
				<input
					className='input'
					type='search'
					aria-label='Search logs'
					placeholder='Search logs'
					value={logs.query}
					onChange={(event) => logs.setQuery(event.target.value)}
				/>
			</label>
			{logs.sources.length > 1 && (
				<select
					className='select sys-source'
					aria-label='Log source'
					value={logs.source}
					onChange={(event) => logs.setSource(event.target.value)}>
					<option value='all'>All sources</option>
					{logs.sources.map((source) => (
						<option key={source} value={source}>
							{source}
						</option>
					))}
				</select>
			)}
			<label className='sys-switch'>
				<input type='checkbox' checked={logs.autoRefresh} onChange={(event) => logs.setAutoRefresh(event.target.checked)} />
				<span>Auto-refresh</span>
			</label>
			<div className='sys-toolbar-actions'>
				<button
					className='icon-button ghost'
					type='button'
					aria-label='Refresh logs'
					title='Refresh'
					onClick={() => void logs.refresh()}
					disabled={logs.loading}>
					<RefreshCw size={15} aria-hidden='true' />
				</button>
				<button
					className='icon-button ghost'
					type='button'
					aria-label='Download .log'
					title='Download .log'
					onClick={onDownload}
					disabled={!logs.rows.length}>
					<Download size={15} aria-hidden='true' />
				</button>
				<button
					className='icon-button ghost'
					type='button'
					aria-label='Clear view'
					title='Clear view'
					onClick={logs.clearView}
					disabled={!logs.rows.length}>
					<Eraser size={15} aria-hidden='true' />
				</button>
			</div>
		</div>
	);
}
