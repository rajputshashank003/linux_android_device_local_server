import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import Modal from '../Modal/Modal';

export type ConfirmOptions = {
	title: string;
	message?: ReactNode;
	confirmLabel?: string;
	cancelLabel?: string;
	danger?: boolean;
	/** When set, the user must type this exact text before confirming. */
	requireText?: string;
};
export type PromptOptions = {
	title: string;
	message?: ReactNode;
	label?: string;
	defaultValue?: string;
	placeholder?: string;
	confirmLabel?: string;
	validate?: (value: string) => string | null;
	inputType?: 'text' | 'number';
};
type DialogApi = {
	confirm: (options: ConfirmOptions) => Promise<boolean>;
	prompt: (options: PromptOptions) => Promise<string | null>;
};
type Pending =
	| { kind: 'confirm'; options: ConfirmOptions; resolve: (value: boolean) => void }
	| { kind: 'prompt'; options: PromptOptions; resolve: (value: string | null) => void };

const DialogContext = createContext<DialogApi | null>(null);

/** In-page replacement for window.confirm / window.prompt, styled and accessible. */
export function DialogProvider({ children }: { children: ReactNode }): React.JSX.Element {
	const [pending, setPending] = useState<Pending | null>(null);
	const [value, setValue] = useState('');
	const [error, setError] = useState<string | null>(null);
	const queue = useRef<Pending | null>(null);
	const open = useCallback((next: Pending) => {
		const previous = queue.current;
		if (previous?.kind === 'confirm') previous.resolve(false);
		else if (previous?.kind === 'prompt') previous.resolve(null);
		queue.current = next;
		setValue(next.kind === 'prompt' ? (next.options.defaultValue ?? '') : '');
		setError(null);
		setPending(next);
	}, []);
	const api = useMemo<DialogApi>(
		() => ({
			confirm: (options) => new Promise<boolean>((resolve) => open({ kind: 'confirm', options, resolve })),
			prompt: (options) => new Promise<string | null>((resolve) => open({ kind: 'prompt', options, resolve })),
		}),
		[open],
	);
	const finish = useCallback(
		(accepted: boolean) => {
			const current = queue.current;
			if (!current) return;
			if (current.kind === 'prompt' && accepted) {
				const problem = current.options.validate?.(value) ?? null;
				if (problem) {
					setError(problem);
					return;
				}
			}
			queue.current = null;
			setPending(null);
			if (current.kind === 'confirm') current.resolve(accepted);
			else current.resolve(accepted ? value : null);
		},
		[value],
	);
	const cancel = useCallback(() => finish(false), [finish]);
	const requireText = pending?.kind === 'confirm' ? pending.options.requireText : undefined;
	const blocked = Boolean(requireText) && value.trim() !== requireText;
	return (
		<DialogContext.Provider value={api}>
			{children}
			{pending && (
				<Modal
					title={pending.options.title}
					onClose={cancel}
					width={440}
					footer={
						<>
							<button className='button' type='button' onClick={cancel}>
								{(pending.kind === 'confirm' && pending.options.cancelLabel) || 'Cancel'}
							</button>
							<button
								className={pending.kind === 'confirm' && pending.options.danger ? 'button danger solid' : 'button primary'}
								type='submit'
								form='dialog-form'
								disabled={blocked}>
								{pending.options.confirmLabel || (pending.kind === 'confirm' ? 'Confirm' : 'Save')}
							</button>
						</>
					}>
					<form
						id='dialog-form'
						className='dialog-form'
						onSubmit={(event) => {
							event.preventDefault();
							if (!blocked) finish(true);
						}}>
						{pending.options.message && <div className='dialog-message'>{pending.options.message}</div>}
						{(pending.kind === 'prompt' || requireText) && (
							<label className='field'>
								<span>{pending.kind === 'prompt' ? pending.options.label || pending.options.title : `Type ${requireText} to confirm`}</span>
								<input
									data-autofocus
									className='input'
									type={pending.kind === 'prompt' ? (pending.options.inputType ?? 'text') : 'text'}
									value={value}
									placeholder={pending.kind === 'prompt' ? pending.options.placeholder : requireText}
									aria-invalid={Boolean(error)}
									onChange={(event) => {
										setValue(event.target.value);
										setError(null);
									}}
								/>
								{error && (
									<small className='dialog-error' role='alert'>
										{error}
									</small>
								)}
							</label>
						)}
					</form>
				</Modal>
			)}
		</DialogContext.Provider>
	);
}

export function useDialog(): DialogApi {
	const value = useContext(DialogContext);
	if (!value) throw new Error('useDialog must be used inside DialogProvider.');
	return value;
}
