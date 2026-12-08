import type { ReactNode } from 'react';
import type { HostingStatus } from '../../../utils/api_request/hosting';
import { formatBytes } from '../../../utils/format';

type Row = { label: string; value: ReactNode; ok?: boolean };

function Availability({ ok }: { ok: boolean }) {
	return <span className={`badge ${ok ? 'success' : ''}`.trim()}>{ok ? 'Available' : 'Unavailable'}</span>;
}

const ofTotal = (free: unknown, total: unknown) =>
	free === null || free === undefined
		? 'Unavailable'
		: total
			? `${formatBytes(free)} free of ${formatBytes(total)}`
			: `${formatBytes(free)} free`;

export function runtimeRows(status: HostingStatus): Row[] {
	const resources = status.resources ?? {};
	const node = status.nodeSource ?? {};
	const proot = status.backends?.find((backend) => backend.id === 'proot-oci');
	const ociOk = proot ? proot.status === 'AVAILABLE' : Boolean(status.available);
	return [
		{ label: 'Container images', value: status.runtime?.name || proot?.name || 'PRoot-Distro OCI', ok: ociOk },
		{
			label: 'Node.js source',
			value: node.available ? [node.version, node.architecture && `(${node.architecture})`].filter(Boolean).join(' ') : 'Termux Node.js',
			ok: Boolean(node.available),
		},
		{ label: 'Architecture', value: status.runtime?.architecture || node.architecture || 'Unknown' },
		{ label: 'Memory', value: ofTotal(resources.memoryAvailableBytes, resources.memoryTotalBytes) },
		{ label: 'Storage', value: ofTotal(resources.storageFreeBytes ?? status.storageFreeBytes, resources.storageTotalBytes) },
		{ label: 'Active deployments', value: resources.activeDeployments ?? '—' },
		{ label: 'Public publishing', value: status.publicPublishingAvailable ? 'Configured' : 'Not configured' },
	];
}

type Props = { status: HostingStatus | null; error: string; loaded: boolean };

export default function RuntimeCard({ status, error, loaded }: Props): React.JSX.Element {
	const warnings = status?.resources?.warnings ?? [];
	return (
		<section className='card host-runtime' aria-labelledby='host-runtime-title'>
			<header className='card-header'>
				<h2 id='host-runtime-title'>Runtime & resources</h2>
				{status && <Availability ok={Boolean(status.available || status.nodeSource?.available)} />}
			</header>
			<div className='card-body'>
				{!loaded && (
					<div className='host-skeleton-rows' aria-hidden='true'>
						{[0, 1, 2, 3].map((i) => (
							<span key={i} className='skeleton' />
						))}
					</div>
				)}
				{loaded && !status && (
					<p className='notice error' role='alert'>
						{error || 'Hosting runtime status is unavailable.'}
					</p>
				)}
				{status && (
					<>
						<dl className='host-dl'>
							{runtimeRows(status).map((row) => (
								<div key={row.label}>
									<dt>{row.label}</dt>
									<dd>
										<span className='mono-num'>{row.value}</span>
										{row.ok !== undefined && <Availability ok={row.ok} />}
									</dd>
								</div>
							))}
						</dl>
						{warnings.length > 0 && (
							<ul className='notice warning host-warnings' role='status'>
								{warnings.map((warning) => (
									<li key={warning}>{warning}</li>
								))}
							</ul>
						)}
						{!status.publicPublishingAvailable && status.publicPublishingMessage && (
							<p className='host-footnote'>{status.publicPublishingMessage}</p>
						)}
						{status.security && <p className='host-footnote'>{status.security}</p>}
					</>
				)}
			</div>
		</section>
	);
}
