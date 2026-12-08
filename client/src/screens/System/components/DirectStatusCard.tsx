import type { DirectHostingStatus } from '../../../utils/api_request/operations';

type DirectStatusCardProps = {
	status: DirectHostingStatus;
};

function originText(status: DirectHostingStatus): string {
	const origin = status.localServer;
	if (!origin) return '—';
	if (origin.httpStatus === 401) return 'Responding · password challenge';
	return origin.responding ? `Responding · HTTP ${origin.httpStatus}` : 'Not responding';
}

function portsText(ports?: Record<string, boolean>): string {
	if (!ports) return 'Not checked';
	return Object.entries(ports)
		.map(([port, free]) => `${port} ${free ? 'free' : 'busy'}`)
		.join(' · ');
}

export default function DirectStatusCard({ status }: DirectStatusCardProps): React.JSX.Element {
	const running = Boolean(status.directProxyRunning);
	const host = status.configuredHostname;
	const updater = status.dnsUpdater ?? {};
	const rows: Array<[string, string]> = [
		['Hostname', host || 'Not configured'],
		['Local server', originText(status)],
		['Caddy', status.caddyInstalled ? 'Installed' : 'Missing · pkg install caddy'],
		['Ports', portsText(status.portAvailability)],
		['Public IPv4', status.outboundPublicIPv4 || 'Not detected'],
		[
			'DNS watcher',
			`${status.goDaddyDnsUpdaterRunning ? 'Running' : 'Stopped'} · ${updater.provider || 'manual'}${updater.enabled ? ' · enabled' : ''}`,
		],
		['Last DNS update', [updater.lastUpdate, updater.lastError].filter(Boolean).map(String).join(' · ') || 'None recorded'],
	];
	return (
		<section className='sys-card' aria-labelledby='sys-direct-status-title'>
			<header className='sys-card-head'>
				<h3 id='sys-direct-status-title'>Proxy status</h3>
				<span className={`badge ${running ? 'success live' : host ? 'warning' : 'plain'}`}>
					{running ? 'Running' : host ? 'Configured · stopped' : 'Not configured'}
				</span>
			</header>
			<dl className='sys-kv'>
				{rows.map(([label, value]) => (
					<div key={label}>
						<dt>{label}</dt>
						<dd>{value}</dd>
					</div>
				))}
			</dl>
		</section>
	);
}
