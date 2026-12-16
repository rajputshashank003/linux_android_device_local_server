import { useState } from 'react';
import { toast } from 'react-hot-toast';
import { Check, X } from 'lucide-react';
import type { LocalStatus } from '../../../utils/api_request/agent';
import type { AgentModel } from '../helpers';
import '../Agent.css';

/** The model toast is one at a time: a second prompt updates it instead of stacking. */
export const MODEL_TOAST_ID = 'model-action';
const PLAIN_TOAST_MS = 5500;
const READY_TOAST_MS = 3500;

/** Resolves false when the action did not succeed (the toast then offers Retry); anything else counts as done. */
type ToastAction = () => void | boolean | Promise<void | boolean>;
type Phase = 'idle' | 'busy' | 'done' | 'failed';

type ActionToastProps = {
	id: string;
	message: string;
	actionLabel: string;
	busyLabel: string;
	doneText: string;
	failedText: string;
	action: ToastAction;
};

/**
 * Stays up while its action runs: the button shows a spinner and the toast cannot time out. On success it says so
 * and closes itself; on failure it stays with Retry. Your message is never sent for you.
 */
export function ActionToast({ id, message, actionLabel, busyLabel, doneText, failedText, action }: ActionToastProps): React.JSX.Element {
	const [phase, setPhase] = useState<Phase>('idle');
	const run = async () => {
		setPhase('busy');
		let ok = true;
		try {
			ok = (await action()) !== false;
		} catch {
			ok = false;
		}
		setPhase(ok ? 'done' : 'failed');
		if (ok) window.setTimeout(() => toast.dismiss(id), READY_TOAST_MS);
	};
	const start = () => void run();
	const dismiss = () => toast.dismiss(id);
	const text = phase === 'done' ? doneText : phase === 'failed' ? failedText : message;
	return (
		<div className='agent-toast' role='status' aria-live='polite' data-phase={phase}>
			{phase === 'done' && <Check className='agent-toast-icon' aria-hidden='true' />}
			<span>{text}</span>
			{phase !== 'done' && (
				<button type='button' className='button sm primary' onClick={start} disabled={phase === 'busy'} aria-busy={phase === 'busy'}>
					{phase === 'busy' && <span className='spinner' aria-hidden='true' />}
					{phase === 'busy' ? busyLabel : phase === 'failed' ? 'Retry' : actionLabel}
				</button>
			)}
			{phase !== 'busy' && (
				<button type='button' className='icon-button agent-toast-close' aria-label='Dismiss' data-tooltip='' onClick={dismiss}>
					<X aria-hidden='true' />
				</button>
			)}
		</div>
	);
}

/** Toast with an optional follow-up action, e.g. "Load model" when the chosen local model is not ready. */
export function showModelToast(
	message: string,
	actionLabel?: string,
	action?: ToastAction,
	labels?: { busy: string; done: string; failed: string },
): void {
	if (!action || !actionLabel) {
		toast.custom(
			() => (
				<div className='agent-toast' role='status'>
					<span>{message}</span>
				</div>
			),
			{ id: MODEL_TOAST_ID, duration: PLAIN_TOAST_MS },
		);
		return;
	}
	toast.custom(
		(item) => (
			<ActionToast
				id={item.id}
				message={message}
				actionLabel={actionLabel}
				busyLabel={labels?.busy ?? 'Working…'}
				doneText={labels?.done ?? 'Done.'}
				failedText={labels?.failed ?? 'That did not work.'}
				action={action}
			/>
		),
		// Infinity: it waits for the person, then for the action; it closes itself once the action succeeds.
		{ id: MODEL_TOAST_ID, duration: Infinity },
	);
}

/**
 * Explain why the chosen local model cannot answer yet and offer the one action that fixes it
 * (legacy sendAgentic / askAgent readiness checks). Returns the message for the status line.
 */
export function promptLocalModel(
	model: AgentModel | undefined,
	local: LocalStatus | null,
	actions: { activate: () => Promise<boolean> | boolean | void; download: () => void | Promise<void> },
): string {
	const name = model?.label || 'The selected model';
	let message: string;
	if (local?.download?.running) message = 'A model download is in progress. Wait for it to finish before sending.';
	else if (!model) message = 'The selected model is unavailable. Choose another model.';
	else if (local?.loadState?.loading) message = `${name} is still loading. Try again when it is ready.`;
	else if (!model.installed && local?.downloadSpaceOk === false) message = `There isn’t enough free storage to download ${name}.`;
	else if (model.installed) {
		message = `${name} isn’t loaded yet. Load it to send your message.`;
		showModelToast(message, 'Load model', actions.activate, {
			busy: 'Loading…',
			done: `${name} is ready. Press Send to send your message.`,
			failed: `Could not load ${name}.`,
		});
		return message;
	} else {
		message = `${name} isn’t installed yet. Download it to send your message.`;
		showModelToast(message, 'Install model', actions.download, {
			busy: 'Starting…',
			done: `Downloading ${name}. You can send once it is installed and loaded.`,
			failed: `Could not start the download of ${name}.`,
		});
		return message;
	}
	showModelToast(message);
	return message;
}
