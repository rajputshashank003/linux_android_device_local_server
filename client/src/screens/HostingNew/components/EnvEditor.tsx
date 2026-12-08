import { Plus, X } from 'lucide-react';
import { MAX_ENV, type EnvRow, type FieldErrors } from '../helpers';

type Props = {
	rows: EnvRow[];
	errors: FieldErrors;
	onAdd: () => void;
	onUpdate: (id: number, patch: { key?: string; value?: string }) => void;
	onRemove: (id: number) => void;
};

/** Environment variables as key/value rows; serialized to the `environment` object by `envToObject`. */
export default function EnvEditor({ rows, errors, onAdd, onUpdate, onRemove }: Props): React.JSX.Element {
	return (
		<fieldset className='host-env'>
			<legend className='host-legend'>Environment variables</legend>
			<p className='host-hint'>Values are stored privately on this device and passed to the app at start. Blank rows are ignored.</p>
			<ul className='host-env-rows'>
				{rows.map((row, index) => {
					const error = errors[`env.${row.id}`];
					const errorId = `host-env-error-${row.id}`;
					return (
						<li key={row.id} className='host-env-row'>
							<input
								className='mono'
								aria-label={`Variable ${index + 1} name`}
								placeholder='KEY'
								value={row.key}
								maxLength={128}
								autoComplete='off'
								spellCheck={false}
								aria-invalid={error ? true : undefined}
								aria-describedby={error ? errorId : undefined}
								onChange={(event) => onUpdate(row.id, { key: event.target.value })}
							/>
							<input
								className='mono'
								aria-label={`Variable ${index + 1} value`}
								placeholder='value'
								value={row.value}
								maxLength={4096}
								autoComplete='off'
								spellCheck={false}
								onChange={(event) => onUpdate(row.id, { value: event.target.value })}
							/>
							<button
								type='button'
								className='icon-button ghost'
								aria-label={`Remove variable ${index + 1}`}
								onClick={() => onRemove(row.id)}>
								<X aria-hidden='true' />
							</button>
							{error && (
								<small id={errorId} className='host-field-error' role='alert'>
									{error}
								</small>
							)}
						</li>
					);
				})}
			</ul>
			{errors.env && (
				<small className='host-field-error' role='alert'>
					{errors.env}
				</small>
			)}
			<button type='button' className='button ghost sm' onClick={onAdd} disabled={rows.length >= MAX_ENV}>
				<Plus aria-hidden='true' />
				Add variable
			</button>
		</fieldset>
	);
}
