import type { DirectHostingStatus } from '../../../utils/api_request/operations';
import { formatDateTime } from '../../../utils/format';

type DirectDiagnosticsProps = {
	report: DirectHostingStatus;
	fresh: boolean;
};

type Item = { label: string; ok: boolean | null; detail?: string };

export function buildDiagnostics(report: DirectHostingStatus): Item[] {
	const ports = report.portAvailability;
	const records = report.dnsRecords ?? {};
	return [
		{ label: 'Local server responding', ok: report.localServer ? Boolean(report.localServer.responding) : null },
		{ label: 'Caddy installed', ok: report.caddyInstalled ?? null },
		{
			label: 'Public IPv4 detected',
			ok: 'outboundPublicIPv4' in report ? Boolean(report.outboundPublicIPv4) : null,
			detail: report.outboundPublicIPv4 || undefined,
		},
		{
			label: 'DNS matches public address',
			ok: report.dnsMatchesObservedPublicAddress ?? null,
			detail: report.dnsHostname ? `A ${records.A?.join(', ') || 'none'} · AAAA ${records.AAAA?.join(', ') || 'none'}` : undefined,
		},
		{ label: 'Port 443 free', ok: ports ? Boolean(ports['443']) : null },
		{ label: 'Port 8080 free', ok: ports ? Boolean(ports['8080']) : null },
		{ label: 'GoDaddy authoritative', ok: report.godaddyAuthoritative ?? null, detail: report.authoritativeNameservers?.join(', ') },
		{ label: 'HTTPS verified', ok: report.httpsVerified ?? null },
	];
}

export default function DirectDiagnostics({ report, fresh }: DirectDiagnosticsProps): React.JSX.Element {
	const items = buildDiagnostics(report);
	return (
		<section className='sys-card' aria-labelledby='sys-direct-diag-title'>
			<header className='sys-card-head'>
				<h3 id='sys-direct-diag-title'>Diagnostics</h3>
				<span className='sys-meta'>
					{fresh ? 'Just ran' : 'Cached'}
					{report.checkedAt ? ` · ${formatDateTime(report.checkedAt)}` : ''}
				</span>
			</header>
			{report.classification && <p className='sys-classification'>{report.classification}</p>}
			<ul className='sys-checks'>
				{items.map((item) => {
					const tone = item.ok === null ? 'idle' : item.ok ? 'ok' : 'bad';
					return (
						<li key={item.label} className='sys-check'>
							<span className={`sys-dot is-${tone}`} aria-hidden='true' />
							<span className='sys-check-label'>{item.label}</span>
							<span className='sys-check-detail'>{item.detail ?? ''}</span>
							<span className={`sys-check-state is-${tone}`}>{item.ok === null ? 'unknown' : item.ok ? 'pass' : 'fail'}</span>
						</li>
					);
				})}
			</ul>
			{report.evidenceLimitations?.length ? (
				<details className='sys-raw'>
					<summary>Evidence limits</summary>
					<ul className='sys-limits'>
						{report.evidenceLimitations.map((line) => (
							<li key={line}>{line}</li>
						))}
					</ul>
				</details>
			) : null}
		</section>
	);
}
