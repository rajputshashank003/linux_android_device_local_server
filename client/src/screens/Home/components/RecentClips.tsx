import { useState } from 'react';
import toast from 'react-hot-toast';
import { Check, ClipboardList, Copy, Pin } from 'lucide-react';
import AppLink from '../../../components/AppShell/AppLink';
import { clipboardApi, type ClipboardItem } from '../../../utils/api_request/clipboard';
import { formatRelative } from '../../../utils/format';

type RecentClipsProps = {
	clips: ClipboardItem[];
};

/** Newest clipboard entries, each one tap from being copied again. */
export default function RecentClips({ clips }: RecentClipsProps): React.JSX.Element {
	const [copied, setCopied] = useState<number | null>(null);
	const copy = async (item: ClipboardItem) => {
		try {
			const entry = await clipboardApi.entry(item.id);
			await navigator.clipboard.writeText(entry.text);
			setCopied(item.id);
			window.setTimeout(() => setCopied((current) => (current === item.id ? null : current)), 1500);
		} catch {
			toast.error('Could not copy. Open the clipboard to copy it from there.');
		}
	};
	const copy_handler = (item: ClipboardItem) => () => void copy(item);
	return (
		<section className='home-panel' aria-labelledby='home-clips-title'>
			<header className='home-panel-head'>
				<h2 id='home-clips-title'>
					<ClipboardList aria-hidden='true' />
					Recent clipboard
				</h2>
				<AppLink href='/admin?section=clipboard' className='home-panel-link'>
					Open clipboard
				</AppLink>
			</header>
			{clips.length ? (
				<ul className='home-clips'>
					{clips.map((item) => (
						<li key={item.id} className='home-clip'>
							<div className='home-clip-text'>
								<span className='home-clip-title'>
									{item.pinned && <Pin aria-label='Pinned' />}
									{item.title || item.autoTitle}
								</span>
								<span className='home-clip-meta'>{formatRelative(item.created)}</span>
							</div>
							<button
								type='button'
								className='icon-button'
								aria-label={copied === item.id ? 'Copied' : `Copy "${item.title || item.autoTitle}"`}
								data-tooltip={copied === item.id ? 'Copied' : 'Copy'}
								onClick={copy_handler(item)}>
								{copied === item.id ? <Check aria-hidden='true' /> : <Copy aria-hidden='true' />}
							</button>
						</li>
					))}
				</ul>
			) : (
				<p className='home-empty'>Copied text you save shows up here, on every device.</p>
			)}
		</section>
	);
}
