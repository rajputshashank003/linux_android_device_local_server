import { Globe, Lock } from 'lucide-react';
import type { Visibility } from '../helpers';

type Props = {
	value: Visibility;
	onChange: (value: Visibility) => void;

	publicUnavailable?: string | null;
};

const OPTIONS = [
	{ value: 'private' as const, title: 'Private', description: 'Reachable only after signing in to YouNode.', icon: Lock },
	{
		value: 'public' as const,
		title: 'Public',
		description: 'Published on a separate HTTPS origin. Anyone with the link can open it.',
		icon: Globe,
	},
];

export default function VisibilityField({ value, onChange, publicUnavailable }: Props): React.JSX.Element {
	return (
		<fieldset className='host-visibility'>
			<legend className='host-legend'>Visibility</legend>
			<div className='host-choice-grid'>
				{OPTIONS.map((option) => {
					const Icon = option.icon;
					const disabled = option.value === 'public' && Boolean(publicUnavailable);
					const selected = value === option.value;
					return (
						<label key={option.value} className={`host-choice${selected ? ' is-selected' : ''}${disabled ? ' is-disabled' : ''}`}>
							<input
								type='radio'
								name='visibility'
								value={option.value}
								checked={selected}
								disabled={disabled}
								onChange={() => onChange(option.value)}
								className='host-visually-hidden'
							/>
							<Icon aria-hidden='true' className='host-choice-icon' />
							<span className='host-choice-text'>
								<strong>{option.title}</strong>
								<span>{option.description}</span>
							</span>
						</label>
					);
				})}
			</div>
			{publicUnavailable && <p className='host-hint'>{publicUnavailable}</p>}
			{value === 'public' && (
				<p className='notice warning'>Public apps bypass YouNode authentication. Only publish applications you trust.</p>
			)}
		</fieldset>
	);
}
