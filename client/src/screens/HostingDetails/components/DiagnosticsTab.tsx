import { Check, X } from 'lucide-react';
import type { Deployment } from '../../../utils/api_request/hosting';
import { formatBytes } from '../../../utils/format';
import { healthLabel, jobSteps } from '../helpers';

export default function DiagnosticsTab({ app }: { app: Deployment }): React.JSX.Element {
	const steps = jobSteps(app);
	const config = app.imageConfiguration;
	const unsupported = app.unsupportedRequirements ?? [];
	const job = app.job;
	return (
		<div className='host-details-grid'>
			<section className='card' aria-labelledby='host-health-title'>
				<header className='card-header'>
					<h2 id='host-health-title'>Health</h2>
				</header>
				<dl className='host-dl card-body'>
					<div>
						<dt>Controller state</dt>
						<dd>{app.status || 'Unknown'}</dd>
					</div>
					<div>
						<dt>Process</dt>
						<dd>{app.running ? 'Process is running' : 'Process is not running'}</dd>
					</div>
					<div>
						<dt>Readiness</dt>
						<dd>{healthLabel(app)}</dd>
					</div>
					<div>
						<dt>Health check</dt>
						<dd>
							HTTP GET <span className='mono'>{app.health_path || '/'}</span>
						</dd>
					</div>
					<div>
						<dt>Architecture</dt>
						<dd>
							{app.architectureCompatible === false
								? `Image (${app.imageArchitecture}) does not match device (${app.hostArchitecture})`
								: app.architectureCompatible
									? 'Compatible with this device'
									: 'Not checked yet'}
						</dd>
					</div>
				</dl>
			</section>
			<section className='card' aria-labelledby='host-job-title'>
				<header className='card-header'>
					<h2 id='host-job-title'>Deployment progress</h2>
				</header>
				<div className='card-body'>
					{steps.length ? (
						<ol className='host-steps'>
							{steps.map((step) => (
								<li key={step.label} className={`is-${step.state}`} aria-current={step.state === 'current' ? 'step' : undefined}>
									<span className='host-step-dot' aria-hidden='true'>
										{step.state === 'done' && <Check />}
										{step.state === 'failed' && <X />}
									</span>
									{step.label}
									<span className='host-visually-hidden'> ({step.state})</span>
								</li>
							))}
						</ol>
					) : (
						<p className='host-hint'>No deployment operation is in progress.</p>
					)}
					{job?.imageBytes ? <p className='host-hint'>Image size {formatBytes(job.imageBytes)}</p> : null}
					{job?.sourceBytes ? <p className='host-hint'>Source size {formatBytes(job.sourceBytes)}</p> : null}
					{job?.lastOutput && <pre className='data-view host-job-output'>{job.lastOutput}</pre>}
				</div>
			</section>
			<section className='card host-span' aria-labelledby='host-notes-title'>
				<header className='card-header'>
					<h2 id='host-notes-title'>Image notes</h2>
				</header>
				<div className='card-body host-notes'>
					{app.error && (
						<p className='notice error' role='alert'>
							{app.error}
						</p>
					)}
					{unsupported.length > 0 && (
						<div className='notice warning'>
							<strong>Unsupported features</strong>
							<ul>
								{unsupported.map((item) => (
									<li key={item}>{item}</li>
								))}
							</ul>
						</div>
					)}
					{config?.dockerHealthcheckConfigured && (
						<p className='notice'>
							This image declares a Docker HEALTHCHECK. The hosting controller does not run it; readiness uses the HTTP health path.
						</p>
					)}
					{config?.volumeDeclarations ? (
						<p className='notice'>
							The image declares {config.volumeDeclarations} VOLUME path{config.volumeDeclarations === 1 ? '' : 's'}; persistent host volume
							mapping is not supported.
						</p>
					) : null}
					{!app.error && !unsupported.length && !config?.dockerHealthcheckConfigured && !config?.volumeDeclarations && (
						<p className='host-hint'>No warnings for this deployment.</p>
					)}
				</div>
			</section>
		</div>
	);
}
