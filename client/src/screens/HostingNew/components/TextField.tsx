import { useId, type InputHTMLAttributes, type ReactNode } from 'react';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & {
	label: string;
	value: string;
	onValue: (value: string) => void;
	hint?: ReactNode;
	error?: string;
	mono?: boolean;
	wide?: boolean;
};

/** `.field` wrapper: label, input, with hint and inline error wired through aria-describedby. */
export default function TextField({ label, value, onValue, hint, error, mono, wide, className, ...rest }: Props) {
	const id = useId();
	const hintId = `${id}-hint`;
	const errorId = `${id}-error`;
	const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;
	return (
		<div className={`field host-field${wide ? ' is-wide' : ''}`}>
			<label className='field-label' htmlFor={id}>
				{label}
			</label>
			<input
				{...rest}
				id={id}
				className={[mono ? 'mono' : '', className ?? ''].join(' ').trim() || undefined}
				value={value}
				aria-invalid={error ? true : undefined}
				aria-describedby={describedBy}
				onChange={(event) => onValue(event.target.value)}
			/>
			{error && (
				<small id={errorId} className='host-field-error' role='alert'>
					{error}
				</small>
			)}
			{hint && <small id={hintId}>{hint}</small>}
		</div>
	);
}
