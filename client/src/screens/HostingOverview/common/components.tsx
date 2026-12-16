import { Link, useLocation } from 'react-router-dom';
import { Check, Copy, LayoutGrid, Layers, Plus } from 'lucide-react';
import { useState } from 'react';
import toast from 'react-hot-toast';
import type { Deployment } from '../../../utils/api_request/hosting';
import { statusLabel, statusTone } from './helpers';

const NAV = [
	{ to: '/host', label: 'Overview', icon: LayoutGrid, match: (path: string) => path === '/host' || path === '/host/' },
	{ to: '/host/new', label: 'New deployment', icon: Plus, match: (path: string) => path === '/host/new' },
	{
		to: '/host/existing',
		label: 'Deployments',
		icon: Layers,
		match: (path: string) => path === '/host/existing' || path.startsWith('/deployed/'),
	},
];

/** Hosting sub-navigation shared by every hosting route (legacy `navState`). */
export function HostNav(): React.JSX.Element {
	const { pathname } = useLocation();
	return (
		<nav className='pill-tabs host-nav' aria-label='Hosting'>
			{NAV.map(({ to, label, icon: Icon, match }) => (
				<Link key={to} to={to} aria-current={match(pathname) ? 'page' : undefined}>
					<Icon aria-hidden='true' />
					{label}
				</Link>
			))}
		</nav>
	);
}

export function StatusBadge({ app }: { app: Deployment }): React.JSX.Element {
	return <span className={`badge ${statusTone(app)}`.trim()}>{statusLabel(app)}</span>;
}

export async function copyText(text: string, what = 'Link'): Promise<boolean> {
	try {
		if (!navigator.clipboard) throw new Error('unavailable');
		await navigator.clipboard.writeText(text);
		toast.success(`${what} copied.`);
		return true;
	} catch {
		toast.error('Clipboard access is unavailable. Copy the text manually.');
		return false;
	}
}

type CopyButtonProps = { text: string; label: string; what?: string; className?: string; showLabel?: boolean };

export function CopyButton({ text, label, what, className = 'icon-button ghost sm', showLabel }: CopyButtonProps) {
	const [copied, setCopied] = useState(false);
	const onClick = async () => {
		if (await copyText(text, what)) {
			setCopied(true);
			window.setTimeout(() => setCopied(false), 1500);
		}
	};
	return (
		<button type='button' className={className} aria-label={label} data-tooltip={label} onClick={() => void onClick()}>
			{copied ? <Check aria-hidden='true' /> : <Copy aria-hidden='true' />}
			{showLabel && (copied ? 'Copied' : label)}
		</button>
	);
}

/** Lightweight inline error with retry, used when a load fails. */
export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }): React.JSX.Element {
	return (
		<div className='notice error' role='alert'>
			<span>{message}</span>
			<button type='button' className='button sm' onClick={onRetry}>
				Retry
			</button>
		</div>
	);
}
