import { Braces, Globe, HeartPulse, type LucideIcon } from 'lucide-react';
import type { CronKind, CronRecentRun } from '../../../utils/api_request/cron';
import { formatDateTime } from '../../../utils/format';
import { format_ms, run_tone, STATUS_LABELS, type Tone } from '../helpers';

export const KIND_ICONS: Record<CronKind, LucideIcon> = { http: Globe, health: HeartPulse, script: Braces };

export function StatusDot({ tone, label }: { tone: Tone; label?: string }): React.JSX.Element {
	return <span className={`cron-dot ${tone}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}

/** The last runs as small bars, oldest first: green succeeded, red failed, amber skipped, blue going. */
export function RunStrip({ runs, slots = 20 }: { runs: CronRecentRun[]; slots?: number }): React.JSX.Element {
	const failed = runs.filter((run) => run_tone(run.status) === 'bad').length;
	const label = runs.length
		? `Last ${runs.length} run${runs.length === 1 ? '' : 's'}: ${runs.length - failed} without failure, ${failed} failed`
		: 'No runs yet';
	const empty = Math.max(0, slots - runs.length);
	return (
		<span className='cron-strip' role='img' aria-label={label}>
			{Array.from({ length: empty }, (_, index) => (
				<span key={`empty-${index}`} className='cron-bar empty' />
			))}
			{runs.slice(-slots).map((run) => (
				<span
					key={run.id}
					className={`cron-bar ${run_tone(run.status)}`}
					title={`${STATUS_LABELS[run.status] ?? run.status}${run.startedAt ? ` · ${formatDateTime(run.startedAt)}` : ''}${
						run.durationMs !== null ? ` · ${format_ms(run.durationMs)}` : ''
					}`}
				/>
			))}
		</span>
	);
}

type Option<T extends string> = { value: T; label: string; icon?: LucideIcon; disabled?: boolean; hint?: string };

/** A segmented control (one choice of a few), as a radio group. */
export function Segmented<T extends string>({
	label,
	value,
	options,
	onChange,
	size = 'md',
}: {
	label: string;
	value: T;
	options: Array<Option<T>>;
	onChange: (value: T) => void;
	size?: 'sm' | 'md';
}): React.JSX.Element {
	const move = (event: React.KeyboardEvent, index: number) => {
		const step =
			event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
		if (!step) return;
		event.preventDefault();
		const enabled = options.filter((option) => !option.disabled);
		const current = enabled.findIndex((option) => option.value === options[index].value);
		const next = enabled[(current + step + enabled.length) % enabled.length];
		onChange(next.value);
		const group = (event.currentTarget as HTMLElement).parentElement;
		window.setTimeout(() => group?.querySelector<HTMLElement>(`[data-value="${next.value}"]`)?.focus(), 0);
	};
	return (
		<div className={`cron-segmented ${size}`} role='radiogroup' aria-label={label}>
			{options.map((option, index) => {
				const Icon = option.icon;
				const checked = option.value === value;
				return (
					<button
						key={option.value}
						type='button'
						role='radio'
						aria-checked={checked}
						tabIndex={checked ? 0 : -1}
						data-value={option.value}
						disabled={option.disabled}
						title={option.hint}
						onClick={() => onChange(option.value)}
						onKeyDown={(event) => move(event, index)}>
						{Icon && <Icon size={14} aria-hidden='true' />}
						<span>{option.label}</span>
					</button>
				);
			})}
		</div>
	);
}
