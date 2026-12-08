import useHostingNew from './useHostingNew';
import HostPage from '../HostingOverview/common/HostPage';
import { inferName } from '../HostingOverview/common/helpers';
import TypeChooser from './components/TypeChooser';
import TextField from './components/TextField';
import SourceFields from './components/SourceFields';
import EnvEditor from './components/EnvEditor';
import VisibilityField from './components/VisibilityField';
import DeployFooter from './components/DeployFooter';

export default function HostingNew(): React.JSX.Element {
	const form = useHostingNew();
	const { values, errors, setField } = form;
	const node = values.kind === 'node-source';
	const publicUnavailable =
		form.status && form.status.publicPublishingAvailable === false
			? form.status.publicPublishingMessage || 'Public publishing is not configured on this server.'
			: null;
	return (
		<HostPage title='New deployment' description='Run a container image or a public GitHub Node.js repository on this device.'>
			<form className='host-form' onSubmit={(event) => void form.submit(event)} noValidate aria-label='New deployment'>
				{form.statusError && <p className='notice warning'>{form.statusError}</p>}
				<section className='card card-pad host-form-section'>
					<TypeChooser kind={values.kind} onChange={form.setKind} />
				</section>
				<section className='card card-pad host-form-section' aria-labelledby='host-source-title'>
					<h2 id='host-source-title' className='host-section-title'>
						{node ? 'GitHub repository' : 'Image'}
					</h2>
					<SourceFields values={values} errors={errors} setField={setField} />
				</section>
				<section className='card card-pad host-form-section' aria-labelledby='host-app-title'>
					<h2 id='host-app-title' className='host-section-title'>
						Application
					</h2>
					<div className='host-form-grid'>
						<TextField
							label='Name (optional)'
							value={values.name}
							onValue={(value) => setField('name', value)}
							placeholder={inferName(values.kind, values.image, values.repository)}
							hint='Leave blank to use the image or repository name.'
							maxLength={80}
							wide
						/>
						<TextField
							label='Port'
							type='number'
							inputMode='numeric'
							min={node ? 1024 : 1}
							max={65535}
							value={values.port}
							onValue={(value) => setField('port', value)}
							error={errors.port}
							placeholder={node ? '8080' : 'Auto-detect'}
							hint={node ? 'Non-privileged port the app listens on (1024–65535).' : 'Blank uses the single TCP port the image EXPOSEs.'}
						/>
						<TextField
							label='Health-check path'
							value={values.healthPath}
							onValue={(value) => setField('healthPath', value)}
							error={errors.healthPath}
							hint='HTTP path polled to decide when the app is ready.'
							maxLength={512}
							mono
						/>
					</div>
				</section>
				<section className='card card-pad host-form-section'>
					<EnvEditor rows={values.env} errors={errors} onAdd={form.addEnv} onUpdate={form.updateEnv} onRemove={form.removeEnv} />
				</section>
				<section className='card card-pad host-form-section'>
					<VisibilityField value={values.visibility} onChange={form.setVisibility} publicUnavailable={publicUnavailable} />
				</section>
				{form.submitError && (
					<div className='notice error' role='alert'>
						{form.submitError}
					</div>
				)}
				<DeployFooter kind={values.kind} submitting={form.submitting} errorCount={form.errorCount} />
			</form>
		</HostPage>
	);
}
