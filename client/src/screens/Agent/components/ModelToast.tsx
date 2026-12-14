import { toast } from 'react-hot-toast';
import type { LocalStatus } from '../../../utils/api_request/agent';
import type { AgentModel } from '../helpers';
import '../Agent.css';

/** Toast with a single follow-up action, e.g. "Load model" when the chosen local model is not ready. */
export function showModelToast(message: string, actionLabel?: string, action?: () => void): void {
	toast.custom(
		(item) => (
			<div className='agent-toast' role='status'>
				<span>{message}</span>
				{action && actionLabel && (
					<button
						type='button'
						className='button sm primary'
						onClick={() => {
							toast.dismiss(item.id);
							action();
						}}>
						{actionLabel}
					</button>
				)}
			</div>
		),
		{ duration: 5500 },
	);
}

/**
 * Explain why the chosen local model cannot answer yet and offer the one action that fixes it
 * (legacy sendAgentic / askAgent readiness checks). Returns the message for the status line.
 */
export function promptLocalModel(
	model: AgentModel | undefined,
	local: LocalStatus | null,
	actions: { activate: () => void | Promise<void>; download: () => void | Promise<void> },
): string {
	const name = model?.label || 'The selected model';
	let message: string;
	if (local?.download?.running) message = 'A model download is in progress. Wait for it to finish before sending.';
	else if (!model) message = 'The selected model is unavailable. Choose another model.';
	else if (local?.loadState?.loading) message = `${name} is still loading. Try again when it is ready.`;
	else if (model.minimumRuntimeBuild != null && model.runtimeCompatible !== true)
		message = model.runtimeMessage || `${name} needs a newer llama.cpp runtime.`;
	else if (!model.installed && local?.downloadSpaceOk === false) message = `There isn’t enough free storage to download ${name}.`;
	else if (model.installed) {
		message = `${name} isn’t loaded yet. Load it to send your message.`;
		showModelToast(message, 'Load model', () => void actions.activate());
		return message;
	} else {
		message = `${name} isn’t installed yet. Download it to send your message.`;
		showModelToast(message, 'Install model', () => void actions.download());
		return message;
	}
	showModelToast(message);
	return message;
}
