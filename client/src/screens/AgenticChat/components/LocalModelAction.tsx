import { useAgenticContext } from '../context';

/** The one lifecycle action that applies to the chosen local model, labelled for what it really does. */
export default function LocalModelAction(): React.JSX.Element | null {
	const { models: m } = useAgenticContext();
	const { localModel, readiness, current } = m;
	if (!current) return null;
	const busy = localModel.pending !== null;
	const loading = readiness.state === 'loading' || localModel.pending === 'activate';
	return (
		<div className='agentic-model-action'>
			{loading && <p className='agentic-popover-note'>{localModel.loadText || 'Loading…'}</p>}
			{current.minimumRuntimeBuild != null && current.runtimeCompatible !== true && current.runtimeMessage && (
				<p className='agentic-popover-note is-error'>{current.runtimeMessage}</p>
			)}
			{localModel.recovery && <p className='agentic-popover-note is-error'>{localModel.recovery.message}</p>}
			{readiness.state === 'ready' ? (
				<button type='button' className='button sm' disabled={busy} onClick={() => void localModel.unload()}>
					Unload model
				</button>
			) : readiness.state === 'downloading' ? (
				<button type='button' className='button sm' disabled>
					{readiness.label}
				</button>
			) : current.installed && current.minimumRuntimeBuild != null && current.runtimeCompatible !== true ? (
				<button type='button' className='button sm' disabled>
					{readiness.label}
				</button>
			) : current.installed ? (
				<button type='button' className='button primary sm' disabled={busy || loading} onClick={() => void localModel.activate()}>
					{loading ? 'Loading…' : 'Load model'}
				</button>
			) : (
				<button
					type='button'
					className='button primary sm'
					disabled={busy || m.local?.downloadSpaceOk === false}
					onClick={() => void localModel.download()}>
					Download model
				</button>
			)}
		</div>
	);
}
