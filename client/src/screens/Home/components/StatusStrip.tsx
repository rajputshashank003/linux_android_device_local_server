import { Cpu, Gauge, HardDrive, Radio, Server } from 'lucide-react';
import type { HealthSnapshot } from '../../../utils/api_request/health';
import { links_label, memory_percent, storage_percent, tone_of, uptime_label, type Tone } from '../helpers';

type StatusStripProps = {
	health: HealthSnapshot | null;
	loaded: boolean;
};

type Chip = { key: string; label: string; value: string; tone: Tone; icon: typeof Server };

const percent_tone = (value: number | null): Tone => {
	if (value === null) return 'idle';
	if (value >= 90) return 'bad';
	if (value >= 75) return 'warn';
	return 'ok';
};

/** One line of live device status: server, tunnel, memory, storage and the local model. */
export default function StatusStrip({ health, loaded }: StatusStripProps): React.JSX.Element {
	const memory = memory_percent(health);
	const storage = storage_percent(health);
	const chips: Chip[] = [
		{
			key: 'server',
			label: 'Server',
			value: uptime_label(health?.application?.uptimeSeconds) || (health ? 'Running' : '—'),
			tone: health ? tone_of(health.overall ?? health.application?.state ?? 'ok') : 'idle',
			icon: Server,
		},
		{
			key: 'tunnel',
			label: 'Tunnel',
			value: health?.tunnel?.readyConnections ? links_label(health.tunnel.readyConnections) : (health?.tunnel?.state ?? '—'),
			tone: tone_of(health?.tunnel?.state),
			icon: Radio,
		},
		{ key: 'memory', label: 'Memory', value: memory === null ? '—' : `${memory}%`, tone: percent_tone(memory), icon: Gauge },
		{ key: 'storage', label: 'Storage', value: storage === null ? '—' : `${storage}%`, tone: percent_tone(storage), icon: HardDrive },
		{
			key: 'model',
			label: 'Model',
			value: health?.model?.activeModel || 'Not loaded',
			tone: health?.model?.activeModel ? 'ok' : 'idle',
			icon: Cpu,
		},
	];
	return (
		<ul className='home-status' aria-label='Device status' aria-busy={!loaded}>
			{chips.map(({ key, label, value, tone, icon: Icon }) => (
				<li key={key} className='home-chip' data-tone={tone}>
					<Icon aria-hidden='true' />
					<span className='home-chip-label'>{label}</span>
					<span className='home-chip-value'>{loaded ? value : '…'}</span>
				</li>
			))}
		</ul>
	);
}
