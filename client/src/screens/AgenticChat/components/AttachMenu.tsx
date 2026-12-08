import { useMemo, useState } from 'react';
import { Paperclip } from 'lucide-react';
import { formatBytes } from '../../../utils/format';
import { useAgenticContext } from '../context';
import { MAX_ATTACHMENTS } from '../helpers';
import usePopover from './usePopover';

/** Pick shared files (documents and images) to send as context. */
export default function AttachMenu(): React.JSX.Element {
	const { sharedFiles, loadSharedFiles, attachments, attach, sending } = useAgenticContext();
	const { open, setOpen, ref } = usePopover<HTMLDivElement>();
	const [query, setQuery] = useState('');
	const matches = useMemo(() => {
		const needle = query.trim().toLowerCase();
		return (sharedFiles ?? []).filter((file) => !needle || `${file.name} ${file.path}`.toLowerCase().includes(needle)).slice(0, 100);
	}, [sharedFiles, query]);
	const toggle = () => {
		if (!open && sharedFiles === null) void loadSharedFiles();
		setOpen(!open);
	};
	return (
		<div ref={ref} className='agentic-popover-wrap'>
			<button
				type='button'
				className='icon-button ghost sm'
				aria-label='Attach shared files'
				aria-haspopup='dialog'
				aria-expanded={open}
				disabled={Boolean(sending)}
				onClick={toggle}>
				<Paperclip aria-hidden='true' />
			</button>
			{open && (
				<div className='agentic-popover agentic-attach' role='dialog' aria-label='Attach shared files'>
					<input
						type='search'
						className='input'
						aria-label='Search shared files'
						placeholder='Search shared files'
						value={query}
						onChange={(event) => setQuery(event.target.value)}
					/>
					<p className='agentic-popover-note mono'>
						{attachments.length}/{MAX_ATTACHMENTS} attached
					</p>
					{sharedFiles === null ? (
						<p className='agentic-popover-note'>Loading shared files…</p>
					) : matches.length ? (
						<ul className='agentic-attach-list'>
							{matches.map((file) => {
								const added = attachments.some((entry) => entry.path === file.path);
								return (
									<li key={file.path}>
										<button type='button' disabled={added} onClick={() => attach(file)}>
											<span>{file.name}</span>
											<small>{added ? 'Attached' : file.vision ? 'Image' : formatBytes(file.size)}</small>
										</button>
									</li>
								);
							})}
						</ul>
					) : (
						<p className='agentic-popover-note'>No supported shared files found.</p>
					)}
				</div>
			)}
		</div>
	);
}
