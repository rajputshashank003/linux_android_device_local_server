import { useEffect, useId, useState } from 'react';
import { cronApi, type CronPreview } from '../../../utils/api_request/cron';
import {
	build_expression,
	FREQUENCIES,
	HOUR_STEPS,
	MINUTE_STEPS,
	parse_expression,
	WEEKDAYS,
	zone_time,
	type Builder,
	type Frequency,
} from '../helpers';
import { Segmented } from './bits';

type Props = {
	schedule: string;
	timezone: string;
	timezones: string[];
	onSchedule: (expression: string) => void;
	onTimezone: (timezone: string) => void;
};

const PRESETS: Array<{ label: string; expression: string }> = [
	{ label: 'Every 5 min', expression: '*/5 * * * *' },
	{ label: 'Hourly', expression: '0 * * * *' },
	{ label: 'Daily 09:00', expression: '0 9 * * *' },
	{ label: 'Weekdays 09:00', expression: '0 9 * * 1-5' },
	{ label: 'Mondays', expression: '0 9 * * 1' },
	{ label: 'Monthly', expression: '0 0 1 * *' },
];

/**
 * A friendly schedule builder (every N minutes, hourly, daily, weekly, monthly) that writes a cron expression, a raw
 * cron field for anything else, and a live preview from the server: the plain-English meaning and the next runs.
 */
export default function ScheduleField({ schedule, timezone, timezones, onSchedule, onTimezone }: Props): React.JSX.Element {
	const id = useId();
	const [builder, setBuilder] = useState<Builder>(() => parse_expression(schedule));
	const [preview, setPreview] = useState<CronPreview | null>(null);

	// Re-read the builder when the expression changes from outside (a preset, switching job type).
	useEffect(() => {
		setBuilder((current) => (build_expression(current) === schedule.trim() ? current : parse_expression(schedule)));
	}, [schedule]);

	useEffect(() => {
		let alive = true;
		const timer = window.setTimeout(() => {
			cronApi.preview(schedule, timezone, 3).then(
				(next) => alive && setPreview(next),
				() => alive && setPreview(null),
			);
		}, 300);
		return () => {
			alive = false;
			window.clearTimeout(timer);
		};
	}, [schedule, timezone]);

	const update = (patch: Partial<Builder>) => {
		const next = { ...builder, ...patch };
		if (patch.frequency === 'custom') next.expression = build_expression(builder);
		setBuilder(next);
		onSchedule(build_expression(next));
	};
	const toggleDay = (day: number) => {
		const days = builder.days.includes(day) ? builder.days.filter((value) => value !== day) : [...builder.days, day];
		update({ days: days.length ? days : [day] });
	};

	return (
		<fieldset className='cron-fieldset'>
			<legend className='field-label'>Schedule</legend>
			<Segmented<Frequency>
				label='How often'
				size='sm'
				value={builder.frequency}
				options={FREQUENCIES}
				onChange={(frequency) => update({ frequency })}
			/>
			<div className='cron-schedule-row'>
				{builder.frequency === 'minutes' && (
					<label className='field'>
						<span>Every</span>
						<select className='select' value={builder.every} onChange={(event) => update({ every: Number(event.target.value) })}>
							{MINUTE_STEPS.map((step) => (
								<option key={step} value={step}>
									{step === 1 ? 'minute' : `${step} minutes`}
								</option>
							))}
						</select>
					</label>
				)}
				{builder.frequency === 'hours' && (
					<>
						<label className='field'>
							<span>Every</span>
							<select className='select' value={builder.every} onChange={(event) => update({ every: Number(event.target.value) })}>
								{HOUR_STEPS.map((step) => (
									<option key={step} value={step}>
										{step === 1 ? 'hour' : `${step} hours`}
									</option>
								))}
							</select>
						</label>
						<label className='field'>
							<span>At minute</span>
							<input
								className='input'
								type='number'
								min={0}
								max={59}
								value={builder.minute}
								onChange={(event) => update({ minute: Math.max(0, Math.min(59, Number(event.target.value) || 0)) })}
							/>
						</label>
					</>
				)}
				{(builder.frequency === 'daily' || builder.frequency === 'weekly' || builder.frequency === 'monthly') && (
					<label className='field'>
						<span>At</span>
						<input
							className='input'
							type='time'
							value={builder.time}
							onChange={(event) => update({ time: event.target.value || '00:00' })}
						/>
					</label>
				)}
				{builder.frequency === 'monthly' && (
					<label className='field'>
						<span>On day</span>
						<select className='select' value={builder.dayOfMonth} onChange={(event) => update({ dayOfMonth: Number(event.target.value) })}>
							{Array.from({ length: 31 }, (_, index) => index + 1).map((day) => (
								<option key={day} value={day}>
									{day}
								</option>
							))}
						</select>
					</label>
				)}
				{builder.frequency === 'custom' && (
					<label className='field cron-grow'>
						<span>Cron expression</span>
						<input
							className='input mono'
							value={builder.expression}
							spellCheck={false}
							autoCapitalize='off'
							aria-describedby={`${id}-preview`}
							placeholder='*/15 9-17 * * 1-5'
							onChange={(event) => {
								setBuilder({ ...builder, expression: event.target.value });
								onSchedule(event.target.value);
							}}
						/>
						<small>minute hour day-of-month month weekday, or @hourly, @daily, @weekly, @monthly</small>
					</label>
				)}
				<label className='field cron-grow'>
					<span>Timezone</span>
					<select className='select' value={timezone} onChange={(event) => onTimezone(event.target.value)}>
						{(timezones.includes(timezone) ? timezones : [timezone, ...timezones]).map((zone) => (
							<option key={zone} value={zone}>
								{zone.replace(/_/g, ' ')}
							</option>
						))}
					</select>
				</label>
			</div>
			{builder.frequency === 'weekly' && (
				<div className='cron-days' role='group' aria-label='Days of the week'>
					{WEEKDAYS.map((day) => (
						<button
							key={day.value}
							type='button'
							className='cron-day'
							aria-pressed={builder.days.includes(day.value)}
							aria-label={day.label}
							onClick={() => toggleDay(day.value)}>
							{day.short}
						</button>
					))}
				</div>
			)}
			{builder.frequency === 'custom' && (
				<div className='cron-presets' role='group' aria-label='Common schedules'>
					{PRESETS.map((preset) => (
						<button
							key={preset.expression}
							type='button'
							className='button sm ghost'
							onClick={() => {
								setBuilder({ ...builder, expression: preset.expression });
								onSchedule(preset.expression);
							}}>
							{preset.label}
						</button>
					))}
				</div>
			)}
			<p id={`${id}-preview`} className={`cron-preview${preview && !preview.valid ? ' error' : ''}`} aria-live='polite'>
				{preview ? (
					preview.valid ? (
						<>
							<strong>{preview.description}</strong>
							{preview.next.length > 0 && (
								<span className='muted'> · next {preview.next.map((at) => zone_time(at, timezone)).join(', ')}</span>
							)}
							<code className='mono cron-expression'>{schedule}</code>
						</>
					) : (
						preview.error
					)
				) : (
					<span className='muted'>Checking the schedule…</span>
				)}
			</p>
		</fieldset>
	);
}
