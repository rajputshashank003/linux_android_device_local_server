import { Link } from 'react-router-dom';
import { ArrowRight, Layers, Rocket } from 'lucide-react';

export default function ActionCards({ total }: { total: number }): React.JSX.Element {
	return (
		<div className='host-action-cards'>
			<Link className='card host-action-card' to='/host/new'>
				<span className='host-action-icon' aria-hidden='true'>
					<Rocket />
				</span>
				<span className='host-action-text'>
					<strong>Deploy a new app</strong>
					<span>Run an OCI container image or a public GitHub Node.js repository.</span>
				</span>
				<ArrowRight className='host-action-arrow' aria-hidden='true' />
			</Link>
			<Link className='card host-action-card' to='/host/existing'>
				<span className='host-action-icon' aria-hidden='true'>
					<Layers />
				</span>
				<span className='host-action-text'>
					<strong>Manage deployments</strong>
					<span>{total === 1 ? '1 deployment' : `${total} deployments`} · start, stop, inspect logs and diagnostics.</span>
				</span>
				<ArrowRight className='host-action-arrow' aria-hidden='true' />
			</Link>
		</div>
	);
}
