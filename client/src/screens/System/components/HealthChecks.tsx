import type { HealthSnapshot, LiveState, ReadyState } from '../../../utils/api_request/health';
import { formatDuration } from '../../../utils/format';
import { stateTone, type Tone } from '../helpers';
import type { CheckResult } from '../useHealth';

type HealthChecksProps = {
	snapshot: HealthSnapshot;
	live: CheckResult<LiveState>;
	ready: CheckResult<ReadyState>;
	probing: boolean;
	onProbe: () => void;
};

type Check = { key: string; label: string; state: string; detail: string; tone: Tone };

export function buildChecks(snapshot: HealthSnapshot, live: CheckResult<LiveState>, ready: CheckResult<ReadyState>): Check[] {
	const checks: Check[] = [];
	const liveState = live.data?.state ?? (live.error ? 'unavailable' : 'checking');
	checks.push({
		key: 'live',
		label: 'Liveness',
		state: liveState,
		detail: live.error || `Process up ${formatDuration(live.data?.uptimeSeconds ?? null)}`,
		tone: stateTone(liveState),
	});
	const readyState = ready.data?.state ?? (ready.error ? 'unavailable' : 'checking');
	checks.push({
		key: 'ready',
		label: 'Readiness',
		state: readyState,
		detail: ready.data?.database ? `Database ${ready.data.database}` : ready.error || 'Waiting for check',
		tone: stateTone(readyState),
	});
	const router = snapshot.openrouter ?? {};
	checks.push({
		key: 'openrouter',
		label: 'OpenRouter',
		state: String(router.state ?? 'unavailable'),
		detail: router.httpStatus
			? `HTTP ${router.httpStatus}`
			: router.state === 'configured'
				? 'Key configured; connection not checked'
				: router.error
					? String(router.error)
					: 'Provider not configured',
		tone: stateTone(router.state),
	});
	const optional: Array<[string, string, { state?: string; [key: string]: unknown } | undefined, string]> = [
		['database', 'Database', snapshot.database, 'Embedded SQLite'],
		['model', 'Local model', snapshot.model, String(snapshot.model?.activeModel || 'No model loaded')],
		['tunnel', 'Cloudflare tunnel', snapshot.tunnel, `${snapshot.tunnel?.readyConnections ?? 0} ready connections`],
		['direct', 'Direct hosting', snapshot.directHosting, snapshot.directHosting?.pid ? `PID ${snapshot.directHosting.pid}` : 'Proxy'],
	];
	for (const [key, label, value, detail] of optional) {
		if (!value) continue;
		const state = String(value.state ?? 'unavailable');
		checks.push({ key, label, state, detail, tone: stateTone(state) });
	}
	return checks;
}

export default function HealthChecks({ snapshot, live, ready, probing, onProbe }: HealthChecksProps): React.JSX.Element {
	const checks = buildChecks(snapshot, live, ready);
	return (
		<section className='sys-card' aria-labelledby='sys-checks-title'>
			<header className='sys-card-head'>
				<h3 id='sys-checks-title'>Checks</h3>
				<button className='button sm' type='button' onClick={onProbe} disabled={probing} aria-busy={probing}>
					{probing && <span className='spinner' aria-hidden='true' />}
					{probing ? 'Checking…' : 'Check OpenRouter'}
				</button>
			</header>
			<ul className='sys-checks'>
				{checks.map((check) => (
					<li key={check.key} className='sys-check'>
						<span className={`sys-dot is-${check.tone}`} aria-hidden='true' />
						<span className='sys-check-label'>{check.label}</span>
						<span className='sys-check-detail'>{check.detail}</span>
						<span className={`sys-check-state is-${check.tone}`}>{check.state.replace(/_/g, ' ')}</span>
					</li>
				))}
			</ul>
		</section>
	);
}
