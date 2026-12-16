import { ChevronDown } from 'lucide-react';
import type { AgentProvider } from '../../../utils/api_request/agent';
import { modelReadiness } from '../../Agent/helpers';
import { useAgenticContext } from '../context';
import LocalModelAction from './LocalModelAction';
import usePopover from './usePopover';
import { usePillTabs } from '../../../components/PillTabs/usePillTabs';

const PROVIDERS: Array<{ value: AgentProvider; label: string }> = [
	{ value: 'openrouter', label: 'OpenRouter' },
	{ value: 'local', label: 'Local AI' },
];

/** Compact provider/model pill. Options are filtered by provider and show real readiness. */
export default function ModelPicker(): React.JSX.Element {
	const { models: m } = useAgenticContext();
	const { open, setOpen, ref } = usePopover<HTMLDivElement>();
	const tabsRef = usePillTabs(m.provider);
	const options = m.models.filter((entry) => entry.provider === m.provider);
	const label = m.current?.label ?? (m.loaded ? 'Choose a model' : 'Loading models…');
	return (
		<div ref={ref} className='agentic-popover-wrap'>
			<button
				type='button'
				className='agentic-model-pill'
				aria-haspopup='dialog'
				aria-expanded={open}
				aria-label={`Model: ${label} · ${m.readiness.label}`}
				onClick={() => setOpen(!open)}>
				<span className='agentic-state-dot' data-state={m.readiness.state} aria-hidden='true' />
				<span className='agentic-model-name'>{label}</span>
				<ChevronDown aria-hidden='true' />
			</button>
			{open && (
				<div className='agentic-popover agentic-models' role='dialog' aria-label='Choose model'>
					<div ref={tabsRef} className='pill-tabs' role='tablist' aria-label='Provider'>
						{PROVIDERS.map((entry) => (
							<button
								key={entry.value}
								type='button'
								role='tab'
								aria-selected={m.provider === entry.value}
								onClick={() => m.setProvider(entry.value)}>
								{entry.label}
							</button>
						))}
					</div>
					<ul className='agentic-model-list' role='listbox' aria-label={`${m.provider === 'local' ? 'Local' : 'OpenRouter'} models`}>
						{options.map((entry) => {
							const readiness = modelReadiness(entry, m.local);
							const selected = entry.id === m.model;
							return (
								<li key={entry.id} role='option' aria-selected={selected}>
									<button type='button' onClick={() => m.setModel(entry.id, entry.provider)}>
										<span className='agentic-state-dot' data-state={readiness.state} aria-hidden='true' />
										<span className='agentic-model-text'>
											<span>{entry.label}</span>
											<small>{[entry.meta, readiness.label].filter(Boolean).join(' · ')}</small>
										</span>
									</button>
								</li>
							);
						})}
						{!options.length && (
							<li className='agentic-popover-note'>{m.loaded ? 'No models available for this provider.' : 'Loading models…'}</li>
						)}
					</ul>
					{m.provider === 'openrouter' && m.loaded && !m.config?.configured && (
						<p className='agentic-popover-note'>OpenRouter is not configured. Set it up in Agent.</p>
					)}
					{m.provider === 'local' && <LocalModelAction />}
				</div>
			)}
		</div>
	);
}
