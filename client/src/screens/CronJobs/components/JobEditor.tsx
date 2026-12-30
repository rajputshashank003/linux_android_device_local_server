import { useEffect, useRef, useState } from 'react';
import { FlaskConical, Plus, Trash2 } from 'lucide-react';
import Modal from '../../../components/Modal/Modal';
import {
	CRON_MASK,
	cronApi,
	type CronDraft,
	type CronHttpConfig,
	type CronKind,
	type CronNode,
	type CronScriptConfig,
	type CronTestResult,
} from '../../../utils/api_request/cron';
import {
	BODY_METHODS,
	canonical_zone,
	CATCH_UP_OPTIONS,
	change_kind,
	format_ms,
	HTTP_METHODS,
	is_http,
	KIND_HINTS,
	KIND_LABELS,
	run_tone,
	STATUS_LABELS,
	TONE_BADGE,
} from '../helpers';
import { KIND_ICONS, Segmented } from './bits';
import ScheduleField from './ScheduleField';

type Props = {
	initial: CronDraft;
	defaultScript: string;
	node: CronNode;
	onSave: (draft: CronDraft) => Promise<unknown>;
	onClose: () => void;
};

const KINDS: CronKind[] = ['http', 'health', 'script'];
const SECRET_NAME = /auth|cookie|token|secret|key|password|signature|session/i;

const clamp = (value: string, low: number, high: number, fallback: number) => {
	const number = Number(value);
	return Number.isFinite(number) ? Math.max(low, Math.min(high, Math.round(number))) : fallback;
};

/** Create or edit a job, try it once without saving, then save. */
export default function JobEditor({ initial, defaultScript, node, onSave, onClose }: Props): React.JSX.Element {
	const [draft, setDraft] = useState<CronDraft>(initial);
	const [timezones, setTimezones] = useState<string[]>([]);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState('');
	const [testing, setTesting] = useState(false);
	const [test, setTest] = useState<CronTestResult | null>(null);
	const abort = useRef<AbortController | null>(null);
	const result = useRef<HTMLElement>(null);
	const editing = Boolean(initial.id);
	const creating = useRef(!initial.id); // read once: the timezone fix-up below applies to new jobs only

	useEffect(() => {
		cronApi.timezones().then(
			(result) => {
				setTimezones(result.timezones);
				// A new job starts in the browser's zone; use the server's name for it when the browser gave an alias.
				if (creating.current)
					setDraft((current) => ({ ...current, timezone: canonical_zone(current.timezone, result.timezones, result.server) }));
			},
			() => setTimezones([]),
		);
		return () => abort.current?.abort();
	}, []);

	const set = (patch: Partial<CronDraft>) => setDraft((current) => ({ ...current, ...patch }));
	const setHttp = (patch: Partial<CronHttpConfig>) =>
		setDraft((current) => (is_http(current.config) ? { ...current, config: { ...current.config, ...patch } } : current));
	const setScript = (patch: Partial<CronScriptConfig>) =>
		setDraft((current) => (is_http(current.config) ? current : { ...current, config: { ...current.config, ...patch } }));

	const runTest = async () => {
		abort.current?.abort();
		const controller = new AbortController();
		abort.current = controller;
		setTesting(true);
		setTest(null);
		setError('');
		try {
			setTest(await cronApi.test(draft, controller.signal));
			// The result sits under the form: bring it into view (on a phone it is below the fold).
			window.requestAnimationFrame(() => result.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
		} catch (cause) {
			if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'The test did not run.');
		} finally {
			if (abort.current === controller) setTesting(false);
		}
	};
	const save = async (event: React.FormEvent) => {
		event.preventDefault();
		setSaving(true);
		setError('');
		try {
			await onSave(draft);
			onClose();
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : 'The job could not be saved.');
		} finally {
			setSaving(false);
		}
	};

	const http = is_http(draft.config) ? draft.config : null;
	const script = is_http(draft.config) ? null : draft.config;
	const health = draft.kind === 'health';
	const scriptBlocked = draft.kind === 'script' && !node.available;
	const formId = 'cron-editor-form';
	return (
		<Modal
			title={editing ? `Edit ${initial.name}` : 'New cron job'}
			onClose={onClose}
			width={760}
			bodyClassName='cron-editor-body'
			footer={
				<>
					<button type='button' className='button' onClick={() => void runTest()} disabled={testing || scriptBlocked}>
						<FlaskConical size={15} aria-hidden='true' />
						{testing ? 'Testing…' : 'Test run'}
					</button>
					<span className='cron-footer-gap' />
					<button type='button' className='button ghost' onClick={onClose}>
						Cancel
					</button>
					<button type='submit' form={formId} className='button primary' disabled={saving || scriptBlocked}>
						{saving ? 'Saving…' : editing ? 'Save' : 'Create job'}
					</button>
				</>
			}>
			<form id={formId} className='cron-editor' onSubmit={(event) => void save(event)}>
				<Segmented<CronKind>
					label='Job type'
					value={draft.kind}
					options={KINDS.map((kind) => ({ value: kind, label: KIND_LABELS[kind], icon: KIND_ICONS[kind] }))}
					onChange={(kind) => {
						setDraft((current) => change_kind(current, kind, defaultScript));
						setTest(null);
					}}
				/>
				<p className='field-hint cron-kind-hint'>{KIND_HINTS[draft.kind]}</p>
				{scriptBlocked && (
					<p className='notice warning' role='status'>
						{node.message || 'JavaScript jobs need Node.js 20 or newer on this device.'} In Termux: <code>pkg install nodejs-lts</code>
					</p>
				)}

				<label className='field'>
					<span>Name</span>
					<input
						className='input'
						data-autofocus
						required
						maxLength={80}
						value={draft.name}
						placeholder={health ? 'My website is up' : draft.kind === 'script' ? 'Log the weather' : 'Ping my webhook'}
						onChange={(event) => set({ name: event.target.value })}
					/>
				</label>

				<ScheduleField
					schedule={draft.schedule}
					timezone={draft.timezone}
					timezones={timezones}
					onSchedule={(schedule) => set({ schedule })}
					onTimezone={(timezone) => set({ timezone })}
				/>

				{http && (
					<fieldset className='cron-fieldset'>
						<legend className='field-label'>{health ? 'What to check' : 'Request'}</legend>
						<div className='cron-url-row'>
							<label className='field cron-method'>
								<span>Method</span>
								<select className='select' value={http.method} onChange={(event) => setHttp({ method: event.target.value })}>
									{(health ? ['GET', 'HEAD'] : HTTP_METHODS).map((method) => (
										<option key={method}>{method}</option>
									))}
								</select>
							</label>
							<label className='field cron-grow'>
								<span>URL</span>
								<input
									className='input mono'
									type='url'
									required
									inputMode='url'
									spellCheck={false}
									autoCapitalize='off'
									placeholder='https://example.com/health'
									value={http.url}
									onChange={(event) => setHttp({ url: event.target.value })}
								/>
							</label>
						</div>
						<small className='field-hint'>Local network addresses work too, so you can watch other devices at home.</small>
						<HeadersEditor headers={http.headers} onChange={(headers) => setHttp({ headers })} />
						{BODY_METHODS.includes(http.method) && (
							<label className='field'>
								<span>Body</span>
								<textarea
									className='textarea mono'
									rows={4}
									spellCheck={false}
									value={http.body}
									placeholder='{"hello": "world"}'
									onChange={(event) => setHttp({ body: event.target.value })}
								/>
							</label>
						)}
						<div className='cron-grid-3'>
							<label className='field'>
								<span>Success when status is</span>
								<input
									className='input mono'
									value={http.expectStatus}
									placeholder='2xx'
									onChange={(event) => setHttp({ expectStatus: event.target.value })}
								/>
								<small>e.g. 2xx, 200, 200-299 or 200,301</small>
							</label>
							<label className='field'>
								<span>Timeout (s)</span>
								<input
									className='input'
									type='number'
									min={1}
									max={health ? 60 : 120}
									value={http.timeout}
									onChange={(event) => setHttp({ timeout: clamp(event.target.value, 1, health ? 60 : 120, 30) })}
								/>
							</label>
							{health && (
								<label className='field'>
									<span>Slower than (ms) fails</span>
									<input
										className='input'
										type='number'
										min={0}
										max={60000}
										value={http.maxMs ?? 0}
										onChange={(event) => setHttp({ maxMs: clamp(event.target.value, 0, 60000, 0) })}
									/>
									<small>0 = no limit</small>
								</label>
							)}
						</div>
						<div className='cron-keyword'>
							<label className='field cron-grow'>
								<span>Response text</span>
								<input
									className='input'
									value={http.keyword}
									maxLength={200}
									placeholder='Optional, e.g. "healthy"'
									onChange={(event) => setHttp({ keyword: event.target.value })}
								/>
							</label>
							<label className='field'>
								<span>Must</span>
								<select
									className='select'
									value={http.keywordMode}
									onChange={(event) => setHttp({ keywordMode: event.target.value as CronHttpConfig['keywordMode'] })}>
									<option value='contains'>contain it</option>
									<option value='absent'>not contain it</option>
								</select>
							</label>
						</div>
						<div className='cron-checks'>
							<label className='cron-check'>
								<input
									type='checkbox'
									checked={http.caseSensitive}
									onChange={(event) => setHttp({ caseSensitive: event.target.checked })}
								/>
								Match case
							</label>
							<label className='cron-check'>
								<input
									type='checkbox'
									checked={http.followRedirects}
									onChange={(event) => setHttp({ followRedirects: event.target.checked })}
								/>
								Follow redirects
							</label>
							<label className='cron-check'>
								<input type='checkbox' checked={http.insecureTls} onChange={(event) => setHttp({ insecureTls: event.target.checked })} />
								Accept self-signed certificates
							</label>
						</div>
					</fieldset>
				)}

				{script && (
					<fieldset className='cron-fieldset'>
						<legend className='field-label'>Code</legend>
						<textarea
							className='textarea mono cron-code'
							rows={12}
							spellCheck={false}
							autoCapitalize='off'
							autoCorrect='off'
							value={script.code}
							aria-label='JavaScript code'
							onChange={(event) => setScript({ code: event.target.value })}
							onKeyDown={(event) => {
								if (event.key !== 'Tab' || event.shiftKey) return;
								event.preventDefault();
								const target = event.currentTarget;
								const { selectionStart, selectionEnd, value } = target;
								setScript({ code: `${value.slice(0, selectionStart)}\t${value.slice(selectionEnd)}` });
								window.requestAnimationFrame(() => target.setSelectionRange(selectionStart + 1, selectionStart + 1));
							}}
						/>
						<small className='field-hint'>
							The body of an async function. You have <code>fetch</code>, <code>console.log</code>, <code>sleep(ms)</code>, timers and{' '}
							<code>ctx</code> (<code>ctx.previous</code> is the last returned value, <code>ctx.scheduledFor</code> the run time). No files
							or shell: it runs in a sandbox.
						</small>
						<div className='cron-grid-3'>
							<label className='field'>
								<span>Timeout (s)</span>
								<input
									className='input'
									type='number'
									min={1}
									max={120}
									value={script.timeout}
									onChange={(event) => setScript({ timeout: clamp(event.target.value, 1, 120, 30) })}
								/>
							</label>
							<label className='field'>
								<span>Memory (MB)</span>
								<input
									className='input'
									type='number'
									min={16}
									max={256}
									value={script.memoryMb}
									onChange={(event) => setScript({ memoryMb: clamp(event.target.value, 16, 256, 64) })}
								/>
							</label>
						</div>
					</fieldset>
				)}

				<fieldset className='cron-fieldset'>
					<legend className='field-label'>When things go wrong</legend>
					<div className='cron-grid-3'>
						<label className='field'>
							<span>Retries</span>
							<select className='select' value={draft.retries} onChange={(event) => set({ retries: Number(event.target.value) })}>
								{[0, 1, 2, 3].map((count) => (
									<option key={count} value={count}>
										{count === 0 ? 'None' : count}
									</option>
								))}
							</select>
						</label>
						<label className='field'>
							<span>Retry after (s)</span>
							<input
								className='input'
								type='number'
								min={5}
								max={300}
								disabled={!draft.retries}
								value={draft.retryDelay}
								onChange={(event) => set({ retryDelay: clamp(event.target.value, 5, 300, 30) })}
							/>
						</label>
						<label className='field'>
							<span>Pause after failures</span>
							<input
								className='input'
								type='number'
								min={0}
								max={100}
								value={draft.pauseAfter}
								onChange={(event) => set({ pauseAfter: clamp(event.target.value, 0, 100, 0) })}
							/>
							<small>0 = never</small>
						</label>
					</div>
					<div className='cron-alert-row'>
						<label className='cron-check'>
							<input type='checkbox' checked={draft.alert} onChange={(event) => set({ alert: event.target.checked })} />
							Alert me after
						</label>
						<select
							className='select cron-inline-select'
							aria-label='Failures in a row before an alert'
							disabled={!draft.alert}
							value={draft.alertAfter}
							onChange={(event) => set({ alertAfter: Number(event.target.value) })}>
							{Array.from({ length: 10 }, (_, index) => index + 1).map((count) => (
								<option key={count} value={count}>
									{count} failure{count === 1 ? '' : 's'}
								</option>
							))}
						</select>
						<span className='muted cron-small'>in a row, and again when it recovers</span>
					</div>
					<div className='field'>
						<span className='field-label'>If YouNode was off when it was due</span>
						<Segmented<CronDraft['catchUp']>
							label='Missed runs'
							size='sm'
							value={draft.catchUp}
							options={CATCH_UP_OPTIONS.map((option) => ({ ...option, disabled: option.value === 'all' && health }))}
							onChange={(catchUp) => set({ catchUp })}
						/>
						<small>{CATCH_UP_OPTIONS.find((option) => option.value === draft.catchUp)?.hint}</small>
					</div>
					<label className='cron-check'>
						<input type='checkbox' checked={draft.enabled} onChange={(event) => set({ enabled: event.target.checked })} />
						Active (runs on its schedule)
					</label>
				</fieldset>

				{error && (
					<p className='notice error' role='alert'>
						{error}
					</p>
				)}
				{(testing || test) && (
					<section ref={result} className='cron-test' aria-live='polite' aria-busy={testing}>
						<h3 className='cron-subhead'>Test run</h3>
						{testing ? (
							<p className='muted cron-small'>Running once, nothing is saved…</p>
						) : (
							test && (
								<>
									<p className='cron-run-summary'>
										<span className={`badge ${TONE_BADGE[run_tone(test.status)]}`}>{STATUS_LABELS[test.status] ?? test.status}</span>
										<span>{test.summary || format_ms(test.durationMs)}</span>
									</p>
									{test.error && <pre className='cron-output error'>{test.error}</pre>}
									{test.output && <pre className='cron-output'>{test.output}</pre>}
								</>
							)
						)}
					</section>
				)}
			</form>
		</Modal>
	);
}

function HeadersEditor({
	headers,
	onChange,
}: {
	headers: CronHttpConfig['headers'];
	onChange: (headers: CronHttpConfig['headers']) => void;
}) {
	const update = (index: number, patch: Partial<CronHttpConfig['headers'][number]>) =>
		onChange(headers.map((header, position) => (position === index ? { ...header, ...patch } : header)));
	return (
		<div className='cron-headers'>
			<span className='field-label'>Headers</span>
			{headers.map((header, index) => {
				const secret = SECRET_NAME.test(header.name);
				return (
					<div key={index} className='cron-header-row'>
						<input
							className='input mono'
							aria-label={`Header ${index + 1} name`}
							placeholder='Authorization'
							value={header.name}
							spellCheck={false}
							onChange={(event) => update(index, { name: event.target.value })}
						/>
						<input
							className='input mono'
							aria-label={`Header ${index + 1} value`}
							placeholder={secret ? 'Kept secret once saved' : 'Value'}
							type={secret && header.value !== CRON_MASK ? 'password' : 'text'}
							value={header.value}
							spellCheck={false}
							onChange={(event) => update(index, { value: event.target.value })}
						/>
						<button
							type='button'
							className='icon-button sm ghost'
							aria-label={`Remove header ${header.name || index + 1}`}
							onClick={() => onChange(headers.filter((_, position) => position !== index))}>
							<Trash2 size={14} aria-hidden='true' />
						</button>
					</div>
				);
			})}
			{headers.some((header) => header.value === CRON_MASK) && (
				<small className='field-hint'>Saved secret values are hidden. Leave them as they are to keep them.</small>
			)}
			{headers.length < 30 && (
				<button type='button' className='button sm ghost cron-add' onClick={() => onChange([...headers, { name: '', value: '' }])}>
					<Plus size={14} aria-hidden='true' />
					Add header
				</button>
			)}
		</div>
	);
}
