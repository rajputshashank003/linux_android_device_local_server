import type { AgentProvider } from '../../../utils/api_request/agent';
import { useAgentContext } from '../context';
import { modelReadiness } from '../helpers';

const PROVIDERS: Array<{ value: AgentProvider; label: string; hint: string }> = [
	{ value: 'openrouter', label: 'OpenRouter', hint: 'Cloud models' },
	{ value: 'local', label: 'Local AI', hint: 'On this device' },
];

/** Provider + model choice. Switching provider only changes the selection; it never refetches. */
export default function ModelCard(): React.JSX.Element {
	const { provider, setProvider, model, setModel, models, config, local, loading, loadError, load, features } = useAgentContext();
	const options = models.filter((entry) => entry.provider === provider);
	const current = options.find((entry) => entry.id === model);
	const readiness = modelReadiness(current, local);
	const providers = features.localAI ? PROVIDERS : PROVIDERS.slice(0, 1);
	const statusLine =
		provider === 'openrouter'
			? loading
				? 'Checking OpenRouter setup…'
				: config?.configured
					? 'OpenRouter key ready · prompts and selected files go to the chosen external provider'
					: 'OpenRouter key not configured · run bash ~/configure_openrouter.sh in Termux'
			: local?.engineAvailable
				? `Local llama.cpp ${local.engineVersion ?? ''}`.trim() + ' · runs privately on this device'
				: loading
					? 'Checking local inference…'
					: 'Local inference engine unavailable';
	return (
		<section className='agent-card' aria-labelledby='agent-model-title'>
			<header className='agent-card-head'>
				<div>
					<p className='eyebrow'>Model</p>
					<h2 id='agent-model-title'>Provider and model</h2>
				</div>
				<span className='agent-ready' data-state={readiness.state}>
					<span className='agent-dot' aria-hidden='true' />
					{readiness.label}
				</span>
			</header>
			<div className='agent-card-body agent-model-body'>
				<div className='agent-segment' role='radiogroup' aria-label='Agent provider'>
					{providers.map((entry) => (
						<button
							key={entry.value}
							type='button'
							role='radio'
							aria-checked={provider === entry.value}
							onClick={() => setProvider(entry.value)}>
							<strong>{entry.label}</strong>
							<small>{entry.hint}</small>
						</button>
					))}
				</div>
				<label className='field agent-model-field'>
					<span>Model</span>
					<select
						className='select'
						aria-label='Agent model'
						value={current ? model : ''}
						disabled={!options.length}
						onChange={(event) => setModel(event.target.value)}>
						{!options.length && <option value=''>{loading ? 'Loading models…' : 'No models available'}</option>}
						{options.map((entry) => (
							<option key={entry.id} value={entry.id}>
								{entry.label}
								{entry.meta ? ` · ${entry.meta}` : ''}
								{entry.provider === 'local' ? (entry.installed ? ' · installed' : ' · not installed') : ''}
							</option>
						))}
					</select>
				</label>
				<p className='agent-status-line'>{statusLine}</p>
				{loadError && (
					<div className='notice error' role='alert'>
						<span>{loadError}</span>
						<button type='button' className='button sm' onClick={() => void load()}>
							Retry
						</button>
					</div>
				)}
			</div>
		</section>
	);
}
