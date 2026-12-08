import { Box, Github } from 'lucide-react';
import type { DeployKind } from '../helpers';

const OPTIONS: Array<{ kind: DeployKind; title: string; description: string; icon: typeof Box }> = [
	{ kind: 'oci', title: 'Container image', description: 'Pull an OCI/Docker image and run it with PRoot.', icon: Box },
	{
		kind: 'node-source',
		title: 'GitHub Node.js repo',
		description: 'Clone a public repo, npm ci, then npm start on Termux Node.js.',
		icon: Github,
	},
];

export default function TypeChooser({ kind, onChange }: { kind: DeployKind; onChange: (kind: DeployKind) => void }) {
	return (
		<fieldset className='host-type-chooser'>
			<legend className='host-legend'>Deployment type</legend>
			<div className='host-type-grid'>
				{OPTIONS.map((option) => {
					const Icon = option.icon;
					const selected = option.kind === kind;
					return (
						<label key={option.kind} className={`host-type-card${selected ? ' is-selected' : ''}`}>
							<input
								type='radio'
								name='deploymentType'
								value={option.kind}
								checked={selected}
								onChange={() => onChange(option.kind)}
								className='host-visually-hidden'
							/>
							<span className='host-type-icon' aria-hidden='true'>
								<Icon />
							</span>
							<span className='host-type-text'>
								<strong>{option.title}</strong>
								<span>{option.description}</span>
							</span>
							<span className='host-radio-dot' aria-hidden='true' />
						</label>
					);
				})}
			</div>
		</fieldset>
	);
}
