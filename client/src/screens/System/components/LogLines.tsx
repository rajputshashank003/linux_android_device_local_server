import { useEffect, useRef } from 'react';
import { MAX_RENDERED_ROWS, type LogRow } from '../logHelpers';

type LogLinesProps = {
	rows: LogRow[];
	label: string;

	emptyText?: string;
	follow?: boolean;
	showSource?: boolean;
	onFollowChange?: (atBottom: boolean) => void;
};

function shortTime(value?: string): string {
	if (!value) return '';
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? value : date.toLocaleTimeString(undefined, { hour12: false });
}

/** Mono log viewer with level-coloured gutters. Renders at most the newest 1000 rows. */
export default function LogLines({
	rows,
	label,
	emptyText = 'No log output yet.',
	follow = true,
	showSource = true,
	onFollowChange,
}: LogLinesProps): React.JSX.Element {
	const viewport = useRef<HTMLDivElement>(null);
	const visible = rows.length > MAX_RENDERED_ROWS ? rows.slice(-MAX_RENDERED_ROWS) : rows;
	useEffect(() => {
		const node = viewport.current;
		if (node && follow) node.scrollTop = node.scrollHeight;
	}, [visible, follow]);
	const onScroll = () => {
		const node = viewport.current;
		if (!node || !onFollowChange) return;
		onFollowChange(node.scrollHeight - node.scrollTop - node.clientHeight < 24);
	};
	return (
		<div className='sys-log' ref={viewport} onScroll={onScroll} role='log' aria-label={label} tabIndex={0}>
			{rows.length > visible.length && (
				<p className='sys-log-cap'>
					Showing the newest {visible.length} of {rows.length} lines
				</p>
			)}
			{visible.length ? (
				visible.map((row) => (
					<div key={row.id} className={`sys-log-row is-${row.level}`}>
						<span className='sys-log-level'>{row.level}</span>
						{row.time !== undefined && (
							<time className='sys-log-time' dateTime={row.time} title={row.time}>
								{shortTime(row.time)}
							</time>
						)}
						{showSource && <span className='sys-log-source'>{row.source}</span>}
						<span className='sys-log-text'>{row.text}</span>
					</div>
				))
			) : (
				<p className='sys-log-empty'>{emptyText}</p>
			)}
		</div>
	);
}
