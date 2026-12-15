import { CircleAlert, X } from 'lucide-react';
import { useLocalModelView } from '../localModelView';
import { describeDiagnostics } from '../helpers';

const DEFAULT_ADVICE = 'Try unloading the active model, close other memory-heavy apps, then measure again. A smaller model may fit better.';

/** Legacy renderModelRecovery: real load diagnostics plus Optimize / Unload / Retry. */
export default function RecoveryPanel(): React.JSX.Element | null {
	const { localModel, features } = useLocalModelView();
	const recovery = localModel.recovery;
	if (!recovery) return null;
	const busy = localModel.pending !== null;
	return (
		<div className='agent-recovery' role='alert'>
			<div className='agent-recovery-head'>
				<CircleAlert aria-hidden='true' />
				<strong>Model loading failed</strong>
				<button type='button' className='icon-button ghost sm' aria-label='Dismiss loading failure' onClick={localModel.clearRecovery}>
					<X aria-hidden='true' />
				</button>
			</div>
			<p>{describeDiagnostics(recovery.message, recovery.diagnostics)}</p>
			<p className='agent-recovery-advice'>{recovery.diagnostics?.recommendedAction || DEFAULT_ADVICE}</p>
			<div className='button-row'>
				{features.memoryOptimization && (
					<button type='button' className='button sm' disabled={busy} onClick={() => void localModel.optimize()}>
						Optimize memory
					</button>
				)}
				<button type='button' className='button sm' disabled={busy} onClick={() => void localModel.unload()}>
					Unload current model
				</button>
				<button type='button' className='button primary sm' disabled={busy} onClick={() => void localModel.activate()}>
					Retry loading
				</button>
			</div>
		</div>
	);
}
