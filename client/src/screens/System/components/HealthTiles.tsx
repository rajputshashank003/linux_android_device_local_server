import { formatBytes, formatDuration } from '../../../utils/format';
import type { HealthSnapshot } from '../../../utils/api_request/health';
import { formatPercent, percentOf, type Sample } from '../helpers';
import type { HealthHistory } from '../useHealth';
import Sparkline from './Sparkline';

type Tile = { key: string; label: string; value: string; meta: string; percent?: number | null; samples?: Sample[] };

type HealthTilesProps = {
	snapshot: HealthSnapshot;
	history: HealthHistory;
};

function isNumber(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value);
}

/** Builds tiles only for fields the API actually returned; null values render as "—". */
export function buildTiles(snapshot: HealthSnapshot, history: HealthHistory): Tile[] {
	const r = snapshot.resources ?? {};
	const storage = r.storage ?? {};
	const memoryPct = percentOf(r.memoryUsedBytes, r.memoryTotalBytes);
	const tiles: Tile[] = [];
	if ('systemCpuPercent' in r || 'cpuPercent' in r) {
		const cpu = r.systemCpuPercent ?? r.cpuPercent;
		tiles.push({
			key: 'cpu',
			label: 'CPU',
			value: formatPercent(cpu),
			meta: isNumber(r.processCpuPercent) ? `Server process ${formatPercent(r.processCpuPercent)}` : 'System aggregate',
			percent: isNumber(cpu) ? cpu : null,
			samples: history.cpu,
		});
	}
	if ('memoryTotalBytes' in r) {
		tiles.push({
			key: 'memory',
			label: 'Memory',
			value: memoryPct === null ? '—' : formatPercent(memoryPct),
			meta: `${formatBytes(r.memoryUsedBytes)} of ${formatBytes(r.memoryTotalBytes)}`,
			percent: memoryPct,
			samples: history.memory,
		});
	}
	if (r.storage) {
		tiles.push({
			key: 'storage',
			label: 'Storage',
			value: formatPercent(storage.usedPercent),
			meta: `${formatBytes(storage.freeBytes)} free of ${formatBytes(storage.totalBytes)}`,
			percent: isNumber(storage.usedPercent) ? storage.usedPercent : null,
			samples: history.storage,
		});
	}
	if (snapshot.application && 'uptimeSeconds' in snapshot.application) {
		tiles.push({
			key: 'uptime',
			label: 'Uptime',
			value: formatDuration(snapshot.application.uptimeSeconds ?? null),
			meta: isNumber(snapshot.api?.responseTimeMs) ? `API ${snapshot.api.responseTimeMs} ms` : 'Server process',
		});
	}
	if ('processRssBytes' in r) {
		tiles.push({ key: 'rss', label: 'Server RSS', value: formatBytes(r.processRssBytes), meta: 'Main process memory' });
	}
	if (isNumber(r.swapTotalBytes) && r.swapTotalBytes > 0) {
		const used = isNumber(r.swapFreeBytes) ? r.swapTotalBytes - r.swapFreeBytes : null;
		tiles.push({
			key: 'swap',
			label: 'Swap',
			value: formatBytes(used),
			meta: `of ${formatBytes(r.swapTotalBytes)}`,
			percent: percentOf(used, r.swapTotalBytes),
		});
	}
	if ('batteryPercent' in r) {
		tiles.push({
			key: 'battery',
			label: 'Battery',
			value: formatPercent(r.batteryPercent, 0),
			meta: 'Device battery',
			percent: r.batteryPercent,
		});
	}
	if ('temperatureC' in r) {
		tiles.push({
			key: 'temperature',
			label: 'Temperature',
			value: isNumber(r.temperatureC) ? `${r.temperatureC.toFixed(1)} °C` : '—',
			meta: 'Device sensor',
		});
	}
	return tiles;
}

export default function HealthTiles({ snapshot, history }: HealthTilesProps): React.JSX.Element {
	const tiles = buildTiles(snapshot, history);
	return (
		<div className='sys-tiles'>
			{tiles.map((tile) => (
				<article key={tile.key} className='sys-tile' aria-label={tile.label}>
					<div className='sys-tile-head'>
						<span className='eyebrow'>{tile.label}</span>
						{tile.samples && <Sparkline samples={tile.samples} label={`${tile.label} history`} />}
					</div>
					<strong className='sys-tile-value'>{tile.value}</strong>
					<span className='sys-tile-meta'>{tile.meta}</span>
					{tile.percent !== undefined && (
						<span className='sys-meter' aria-hidden='true'>
							<span style={{ width: `${Math.max(0, Math.min(100, tile.percent ?? 0))}%` }} />
						</span>
					)}
				</article>
			))}
		</div>
	);
}
