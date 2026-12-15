import { useMemo } from 'react';
import { useFeature } from '../../../context/CapabilitiesContext';
import LocalModelCard from '../../Agent/components/LocalModelCard';
import { LocalModelViewContext, type LocalModelView } from '../../Agent/localModelView';
import { useAgenticContext } from '../context';
import '../../Agent/Agent.css';

/** The Agent tool's local model manager (load, unload, download, logs, recovery), opened from the chat header. */
export default function ModelPanel(): React.JSX.Element {
	const { models } = useAgenticContext();
	const memoryOptimization = useFeature('memoryOptimization');
	const view = useMemo<LocalModelView>(
		() => ({
			local: models.local,
			model: models.model,
			models: models.models,
			localModel: models.localModel,
			features: { memoryOptimization },
		}),
		[models.local, models.model, models.models, models.localModel, memoryOptimization],
	);
	if (models.provider !== 'local') {
		return (
			<section className='agentic-memory agentic-model-panel' aria-label='Model'>
				<p className='agentic-popover-note'>
					{models.current
						? `${models.current.label} runs in the cloud through OpenRouter.`
						: 'Choose a model from the model menu in the composer.'}{' '}
					Switch the provider to Local to load a model on this device.
				</p>
			</section>
		);
	}
	return (
		<div className='agentic-model-panel'>
			<LocalModelViewContext.Provider value={view}>
				<LocalModelCard />
			</LocalModelViewContext.Provider>
		</div>
	);
}
