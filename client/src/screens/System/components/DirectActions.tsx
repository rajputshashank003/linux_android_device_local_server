import type { DirectBusy, DirectHostingValue } from '../useDirectHosting';

type DirectActionsProps = {
	direct: DirectHostingValue;
};

type Action = { key: DirectBusy; label: string; onClick: () => void; disabled: boolean; tone?: string; hint?: string };

export default function DirectActions({ direct }: DirectActionsProps): React.JSX.Element {
	const status = direct.status ?? {};
	const running = Boolean(status.directProxyRunning);
	const host = direct.hostname;
	const updater = status.dnsUpdater ?? {};
	const watcher = Boolean(status.goDaddyDnsUpdaterRunning);
	const proxy: Action[] = [
		{ key: 'diagnose', label: 'Run diagnostics', onClick: () => void direct.diagnose(), disabled: false, tone: 'primary' },
		{ key: 'configure', label: host ? 'Change hostname' : 'Configure hostname', onClick: () => void direct.configure(), disabled: false },
		{
			key: 'start',
			label: 'Start',
			onClick: () => void direct.start(),
			disabled: !host || running || !status.caddyInstalled,
			tone: 'accent',
			hint: !host ? 'Configure a hostname first' : !status.caddyInstalled ? 'Caddy is not installed' : undefined,
		},
		{ key: 'restart', label: 'Restart', onClick: () => void direct.restart(), disabled: !host || !running },
		{ key: 'stop', label: 'Stop', onClick: () => void direct.stop(), disabled: !running, tone: 'danger' },
	];
	const dns: Action[] = [
		{ key: 'dns-update', label: 'Update DNS now', onClick: () => void direct.dnsUpdate(), disabled: !updater.enabled },
		{ key: 'dns-start', label: 'Start watcher', onClick: () => void direct.dnsStart(), disabled: !updater.enabled || watcher },
		{ key: 'dns-stop', label: 'Stop watcher', onClick: () => void direct.dnsStop(), disabled: !watcher },
	];
	const renderGroup = (label: string, actions: Action[]) => (
		<div className='sys-action-group' role='group' aria-label={label}>
			<span className='eyebrow'>{label}</span>
			<div className='button-row'>
				{actions.map((action) => {
					const busy = direct.busy === action.key;
					return (
						<button
							key={action.key}
							type='button'
							className={`button sm ${action.tone ?? ''}`}
							onClick={action.onClick}
							disabled={action.disabled || direct.busy !== null}
							aria-busy={busy}
							data-tooltip={action.hint}>
							{busy && <span className='spinner' aria-hidden='true' />}
							{action.label}
						</button>
					);
				})}
			</div>
		</div>
	);
	return (
		<section className='sys-card sys-actions' aria-label='Direct Hosting actions'>
			{renderGroup('Proxy', proxy)}
			{renderGroup('DNS', dns)}
		</section>
	);
}
