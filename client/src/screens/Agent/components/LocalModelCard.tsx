import { Download, Gauge, Power, ScrollText, Trash2 } from 'lucide-react';
import { formatBytes } from '../../../utils/format';
import { useAgentContext } from '../context';
import { downloadPercent, modelReadiness } from '../helpers';
import OptimizationReport from './OptimizationReport';
import RecoveryPanel from './RecoveryPanel';

const mib = (value: number | null | undefined) => (value == null ? '—' : `${value.toLocaleString()} MiB`);

/** Local model manager: real download progress, load stages, lifecycle actions, recovery and optimization. */
export default function LocalModelCard(): React.JSX.Element {
	const { local, model, models, localModel, features } = useAgentContext();
	const spec = models.find((entry) => entry.id === model && entry.provider === 'local');
	const readiness = modelReadiness(spec, local);
	const percent = downloadPercent(local);
	const download = local?.download;
	const anyBusy = localModel.pending !== null;
	const loadingNow = localModel.pending === 'activate' || Boolean(local?.loadState?.loading);
	const active = Boolean(local?.activeModel && local.activeModel === model && (local.loaded || local.inferenceReady));
	return (
		<section className='agent-card' aria-labelledby='agent-local-title'>
			<header className='agent-card-head'>
				<div>
					<p className='eyebrow'>Local AI</p>
					<h2 id='agent-local-title'>{spec?.label ?? 'Local model'}</h2>
				</div>
				<span className='agent-ready' data-state={readiness.state}>
					<span className='agent-dot' aria-hidden='true' />
					{readiness.label}
				</span>
			</header>
			<div className='agent-card-body'>
				<dl className='agent-facts'>
					<div>
						<dt>Available RAM</dt>
						<dd>
							{mib(local?.availableMemoryMb)}
							{local?.totalMemoryMb != null && <small> of {mib(local.totalMemoryMb)}</small>}
						</dd>
					</div>
					<div>
						<dt>Free storage</dt>
						<dd>{mib(local?.diskFreeMb)}</dd>
					</div>
					<div>
						<dt>Engine</dt>
						<dd>{local?.engineAvailable ? (local.engineVersion ?? 'Available') : 'Unavailable'}</dd>
					</div>
					<div>
						<dt>Model size</dt>
						<dd>{spec?.meta || '—'}</dd>
					</div>
				</dl>
				{local?.memoryPressure && (
					<p className='notice warning'>Memory is low. Close other apps or optimize memory before loading a model.</p>
				)}
				{spec?.minimumRuntimeBuild != null && spec.runtimeCompatible !== true && spec.runtimeMessage && (
					<p className='notice warning'>{spec.runtimeMessage} Loading is blocked until the runtime is verified as compatible.</p>
				)}
				{percent !== null && (
					<div className='agent-progress' role='status'>
						<div className='agent-progress-label'>
							<span>Downloading {download?.model && download.model !== model ? download.model : (spec?.label ?? 'model')}</span>
							<span className='mono'>
								{percent}% · {formatBytes(download?.received)} / {formatBytes(download?.total)}
							</span>
						</div>
						<progress max={100} value={percent} aria-label='Download progress' />
					</div>
				)}
				{loadingNow && (
					<div className='agent-loading' role='status'>
						<span className='spinner' aria-hidden='true' />
						<div>
							<p>{localModel.loadText || `Loading ${spec?.label ?? 'model'}…`}</p>
							{localModel.logTail && <code className='agent-log-tail'>{localModel.logTail}</code>}
						</div>
					</div>
				)}
				<div className='button-row agent-actions'>
					{!spec?.installed ? (
						<button
							type='button'
							className='button primary sm'
							disabled={!spec || anyBusy || Boolean(download?.running) || local?.downloadSpaceOk === false}
							onClick={() => void localModel.download()}>
							<Download aria-hidden='true' />
							Download
						</button>
					) : active ? (
						<button type='button' className='button sm' disabled={anyBusy} onClick={() => void localModel.unload()}>
							<Power aria-hidden='true' />
							Unload
						</button>
					) : spec?.minimumRuntimeBuild != null && spec.runtimeCompatible !== true ? (
						<button type='button' className='button sm' disabled>
							{readiness.label}
						</button>
					) : (
						<button type='button' className='button primary sm' disabled={anyBusy || loadingNow} onClick={() => void localModel.activate()}>
							<Power aria-hidden='true' />
							Load model
						</button>
					)}
					{spec?.installed && (
						<button
							type='button'
							className='button ghost danger sm'
							disabled={anyBusy || loadingNow}
							onClick={() => void localModel.remove()}>
							<Trash2 aria-hidden='true' />
							Delete
						</button>
					)}
					{features.memoryOptimization && (
						<button type='button' className='button ghost sm' disabled={anyBusy} onClick={() => void localModel.optimize()}>
							<Gauge aria-hidden='true' />
							{localModel.pending === 'optimize' ? 'Optimizing…' : 'Optimize memory'}
						</button>
					)}
					<button
						type='button'
						className='button ghost sm'
						disabled={localModel.pending === 'logs'}
						onClick={() => void localModel.openLogs()}>
						<ScrollText aria-hidden='true' />
						Logs
					</button>
				</div>
				{local?.downloadSpaceOk === false && !spec?.installed && (
					<p className='agent-inline-note'>There isn’t enough free storage to download this model.</p>
				)}
				{localModel.recovery && <RecoveryPanel />}
				{localModel.optimization && <OptimizationReport />}
			</div>
		</section>
	);
}
