import type { HostingNewModel } from '../useHostingNew';
import TextField from './TextField';

type Props = Pick<HostingNewModel, 'values' | 'errors' | 'setField'>;

/** Image reference + command override for OCI, or owner/repo/branch for GitHub Node.js source. */
export default function SourceFields({ values, errors, setField }: Props): React.JSX.Element {
	if (values.kind === 'node-source')
		return (
			<div className='host-form-grid'>
				<TextField
					label='GitHub owner'
					value={values.owner}
					onValue={(value) => setField('owner', value)}
					error={errors.owner}
					placeholder='octocat'
					maxLength={39}
					autoComplete='off'
					spellCheck={false}
					mono
				/>
				<TextField
					label='Repository'
					value={values.repository}
					onValue={(value) => setField('repository', value)}
					error={errors.repository}
					placeholder='hello-node'
					maxLength={100}
					autoComplete='off'
					spellCheck={false}
					mono
				/>
				<TextField
					label='Branch'
					value={values.branch}
					onValue={(value) => setField('branch', value)}
					error={errors.branch}
					hint='Defaults to main.'
					maxLength={100}
					autoComplete='off'
					spellCheck={false}
					mono
					wide
				/>
				<p className='notice host-wide'>
					The repository must be public and contain package.json, package-lock.json and an npm start script. Dependencies are installed with
					npm ci (install scripts disabled) and the app runs as the Termux user without PRoot isolation.
				</p>
			</div>
		);
	return (
		<div className='host-form-grid'>
			<TextField
				label='Image reference'
				value={values.image}
				onValue={(value) => setField('image', value)}
				error={errors.image}
				hint='Docker Hub or any OCI registry, e.g. nginx:alpine or ghcr.io/owner/app:1.2.'
				placeholder='nginx:alpine'
				maxLength={256}
				autoComplete='off'
				spellCheck={false}
				mono
				wide
			/>
			<TextField
				label='Command override (optional)'
				value={values.command}
				onValue={(value) => setField('command', value)}
				error={errors.command}
				hint='JSON array of arguments. Shell strings are not accepted.'
				placeholder='["node", "server.js"]'
				autoComplete='off'
				spellCheck={false}
				mono
				wide
			/>
			<p className='notice host-wide'>
				Images must match this device architecture. PRoot is not Docker Engine: no Docker networking, kernel isolation or CPU/RAM limits.
				The app must honour PORT or listen on the assigned port; only HTTP is proxied.
			</p>
		</div>
	);
}
