import { Link } from 'react-router-dom';
import { Rocket } from 'lucide-react';
import type { DeployKind } from '../helpers';

type Props = { kind: DeployKind; submitting: boolean; errorCount: number };

/** Sticky footer with the primary Deploy action and real request progress. */
export default function DeployFooter({ kind, submitting, errorCount }: Props): React.JSX.Element {
	const progress = kind === 'node-source' ? 'Cloning and installing…' : 'Preparing image…';
	return (
		<footer className='host-sticky-footer'>
			<p className='host-footer-status' role='status' aria-live='polite'>
				{submitting ? (
					<>
						<span className='spinner' aria-hidden='true' />
						{progress}
					</>
				) : errorCount > 0 ? (
					<span className='host-footer-error'>{errorCount === 1 ? '1 field needs attention' : `${errorCount} fields need attention`}</span>
				) : (
					<span className='muted'>Deployments start in the background; you will see progress on the details page.</span>
				)}
			</p>
			<div className='button-row'>
				<Link className='button ghost' to='/host'>
					Cancel
				</Link>
				<button type='submit' className='button primary' disabled={submitting} aria-busy={submitting}>
					<Rocket aria-hidden='true' />
					{submitting ? 'Deploying…' : 'Deploy'}
				</button>
			</div>
		</footer>
	);
}
