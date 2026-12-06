import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Rocket, Layers, RefreshCw, ExternalLink } from 'lucide-react';
import { hostingApi } from '../../../utils/api_request/hosting';
import { useParams } from 'react-router-dom';
import { useHostContext } from '../context';
const metric = (items: Array<Record<string, unknown>>, key: string) =>
	key === 'total'
		? items.length
		: key === 'running'
			? items.filter((x) => x.running && x.status === 'running').length
			: key === 'stopped'
				? items.filter((x) => ['stopped', 'failed'].includes(String(x.status)) || !x.running).length
				: items.filter((x) => Boolean(x.public)).length;
function DeploymentList() {
	const v = useHostContext();
	return (
		<div className='deployment-list'>
			{v.apps.map((app) => {
				const id = String(app.id || ''),
					url = String(app.publicUrl || '');
				return (
					<article className='deployment-card' key={id}>
						<header className='deployment-top'>
							<div>
								<h2>{String(app.name || 'Unnamed application')}</h2>
								<small>
									{String(app.image_reference || 'Node.js source')} · {id}
								</small>
							</div>
							<span className={`status ${String(app.status || 'unknown')}`}>{String(app.status || 'Unknown')}</span>
						</header>
						<div className='facts'>
							<span>Runtime: {String(app.runtimeBackend || 'Unavailable')}</span>
							<span>Health: {app.running ? 'Ready' : 'Not currently ready'}</span>
							<span>Visibility: {app.public ? 'Published' : 'Private'}</span>
							<span>Port: {String(app.host_port || 'Unavailable')}</span>
						</div>
						{url.startsWith('https://') && (
							<a className='public-url' href={url} target='_blank' rel='noopener noreferrer'>
								{url} <ExternalLink size={14} />
							</a>
						)}
						<div className='button-row'>
							<Link className='button' to={`/deployed/${encodeURIComponent(id)}`}>
								View Details
							</Link>
							{['start', 'stop', 'restart'].map((action) => (
								<button className='button' key={action} onClick={() => void v.operate(id, action)}>
									{action[0].toUpperCase() + action.slice(1)}
								</button>
							))}
							<button
								className='button danger'
								onClick={() => {
									if (confirm(`Delete ${String(app.name || id)}? This cannot be undone.`)) void v.operate(id, 'delete', { confirm: id });
								}}>
								Delete
							</button>
						</div>
					</article>
				);
			})}
			{!v.loading && !v.apps.length && (
				<div className='empty-state'>
					<h2>No deployments yet</h2>
					<p>Host an application to see it here.</p>
					<Link className='button primary' to='/host/new'>
						Host New
					</Link>
				</div>
			)}
		</div>
	);
}

function DeploymentDetails() {
	const v = useHostContext(),
		{ id = '' } = useParams(),
		app = v.apps[0];
	const [logs, setLogs] = useState('');
	if (!/^[A-Za-z0-9_-]{1,64}$/.test(id))
		return (
			<p className='notice error' role='alert'>
				This deployment ID is invalid.
			</p>
		);
	if (!app) return <p role='status'>Loading deployment details…</p>;
	const run = async (action: string, extra: Record<string, unknown> = {}) => {
		try {
			await v.operate(id, action, extra);
		} catch (e) {
			alert(e instanceof Error ? e.message : 'Action failed.');
		}
	};
	return (
		<div className='detail-grid'>
			<article className='detail-card'>
				<h2>{String(app.name || 'Deployment')}</h2>
				<p>
					Deployment ID: <code>{id}</code>
				</p>
				{Object.entries(app)
					.filter(([key]) => !['environment', 'secrets'].includes(key))
					.map(([key, value]) => (
						<div className='detail-row' key={key}>
							<span>{key}</span>
							<strong>{typeof value === 'object' ? JSON.stringify(value) : String(value ?? 'Not available')}</strong>
						</div>
					))}
				<div className='button-row'>
					{['start', 'stop', 'restart'].map((action) => (
						<button className='button' key={action} onClick={() => void run(action)}>
							{action}
						</button>
					))}
					<button
						className='button danger'
						onClick={() => {
							if (confirm(`Delete deployment ${id}? This cannot be undone.`)) void run('delete', { confirm: id });
						}}>
						Delete
					</button>
				</div>
			</article>
			<article className='detail-card'>
				<h2>Publication</h2>
				<p>{app.public ? 'Published' : 'Private'}</p>
				<button
					className='button'
					onClick={() => {
						const publish = !app.public;
						if (publish && !confirm('Public applications bypass MyFile authentication. Continue only for an application you trust.'))
							return;
						void run('publish', { public: publish });
					}}>
					{app.public ? 'Make private' : 'Publish'}
				</button>
				<button
					className='button'
					onClick={async () => {
						try {
							const data = await hostingApi.logs(id);
							setLogs(JSON.stringify(data, null, 2));
						} catch (e) {
							setLogs(e instanceof Error ? e.message : 'Logs unavailable.');
						}
					}}>
					View logs
				</button>
				<pre className='data-view'>{logs || 'Logs have not been loaded.'}</pre>
			</article>
		</div>
	);
}

function DeployForm() {
	const v = useHostContext();
	const [type, setType] = useState('oci'),
		[busy, setBusy] = useState(false),
		[message, setMessage] = useState('');
	async function submit(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		const f = new FormData(e.currentTarget);
		let command: unknown = [];
		try {
			const raw = String(f.get('command') || '').trim();
			if (type === 'oci' && raw) {
				command = JSON.parse(raw);
				if (!Array.isArray(command) || command.some((x) => typeof x !== 'string'))
					throw new Error('Command must be a JSON array of strings.');
			}
		} catch (err) {
			setMessage(err instanceof Error ? err.message : 'Invalid command.');
			return;
		}
		const environment: Record<string, string> = {};
		for (const line of String(f.get('environment') || '').split(/\r?\n/)) {
			if (!line.trim()) continue;
			const at = line.indexOf('=');
			if (at < 1) {
				setMessage('Environment entries must use KEY=value format.');
				return;
			}
			environment[line.slice(0, at).trim()] = line.slice(at + 1);
		}
		const isPublic = f.get('public') === 'on';
		if (isPublic && !confirm('Public applications bypass MyFile authentication. Continue only for an application you trust.')) return;
		setBusy(true);
		setMessage('Preparing deployment…');
		try {
			const data: Record<string, unknown> = {
				deploymentType: type,
				name: String(f.get('name') || '').trim(),
				image: String(f.get('image') || '').trim(),
				containerPort: f.get('port') ? Number(f.get('port')) : null,
				healthPath: String(f.get('healthPath') || '/'),
				command,
				environment,
				public: isPublic,
			};
			if (type === 'node-source') {
				data.owner = f.get('owner');
				data.repository = f.get('repository');
				data.branch = f.get('branch') || 'main';
				delete data.image;
				delete data.command;
			}
			await v.deploy(data);
			setMessage('Deployment request accepted.');
		} catch (err) {
			setMessage(err instanceof Error ? err.message : 'Deployment failed.');
		} finally {
			setBusy(false);
		}
	}
	return (
		<form className='host-form' onSubmit={submit}>
			<label>
				Application name (optional)
				<input name='name' maxLength={80} />
			</label>
			<label>
				Deployment type
				<select value={type} onChange={(e) => setType(e.target.value)}>
					<option value='oci'>OCI / Docker image (PRoot)</option>
					<option value='node-source'>GitHub Node.js source</option>
				</select>
			</label>
			{type === 'oci' ? (
				<>
					<label className='wide'>
						Docker / OCI image
						<input name='image' required placeholder='nginx:alpine' />
					</label>
					<label>
						Application port
						<input name='port' type='number' min='1' max='65535' />
					</label>
					<label>
						Health-check path
						<input name='healthPath' defaultValue='/' required />
					</label>
					<label className='wide'>
						Command override (JSON argument array)
						<input name='command' placeholder='["node", "server.js"]' />
					</label>
				</>
			) : (
				<>
					<label>
						GitHub owner
						<input name='owner' required />
					</label>
					<label>
						Repository
						<input name='repository' required />
					</label>
					<label>
						Branch
						<input name='branch' defaultValue='main' />
					</label>
					<label>
						Application port
						<input name='port' type='number' min='1' max='65535' />
					</label>
					<input type='hidden' name='healthPath' value='/' />
				</>
			)}
			<label className='wide'>
				Environment variables (KEY=value, one per line)
				<textarea name='environment' rows={5} />
			</label>
			<label className='visibility'>
				<input type='checkbox' name='public' /> Publish this application on a public HTTPS route
			</label>
			<button className='button primary wide' disabled={busy}>
				{busy ? 'Deploying…' : 'Deploy application'}
			</button>
			<p className='wide' role='status'>
				{message}
			</p>
		</form>
	);
}
export default function HostingPanel() {
	const v = useHostContext(),
		navigate = useNavigate();
	if (v.error)
		return (
			<section className='workspace-screen'>
				<h1>My Hosting</h1>
				<p role='alert'>{v.error}</p>
				<button className='button' onClick={() => void v.refresh()}>
					Retry
				</button>
			</section>
		);
	return (
		<section className='workspace-screen'>
			<header className='screen-heading'>
				<div>
					<p className='eyebrow'>Application management</p>
					<h1>
						{v.view === 'new'
							? 'Host New'
							: v.view === 'existing'
								? 'See Existing'
								: v.view === 'details'
									? 'Deployment Details'
									: 'My Hosting'}
					</h1>
					<p>Deploy, manage, and monitor your hosted applications.</p>
				</div>
				<button className='button' onClick={() => void v.refresh()}>
					<RefreshCw size={16} />
					Refresh
				</button>
			</header>
			<nav className='host-nav' aria-label='Hosting navigation'>
				<Link to='/host'>Overview</Link>
				<Link to='/host/new'>Host New</Link>
				<Link to='/host/existing'>See Existing</Link>
			</nav>
			{v.loading && <p role='status'>Loading hosting data…</p>}
			{v.view === 'overview' && (
				<>
					<div className='summary-grid'>
						{[
							['Deployments', 'total'],
							['Running', 'running'],
							['Stopped', 'stopped'],
							['Published', 'published'],
						].map(([label, key]) => (
							<article className='summary-card' key={key}>
								<span>{label}</span>
								<strong>{metric(v.apps, key)}</strong>
							</article>
						))}
					</div>
					<div className='action-grid'>
						<article className='action-card'>
							<Rocket />
							<h2>Host New</h2>
							<p>Deploy a new application to your hosting environment.</p>
							<button className='button primary' onClick={() => navigate('/host/new')}>
								Host New
							</button>
						</article>
						<article className='action-card'>
							<Layers />
							<h2>See Existing</h2>
							<p>View and manage applications that have already been deployed.</p>
							<button className='button primary' onClick={() => navigate('/host/existing')}>
								See Existing
							</button>
						</article>
					</div>
					<pre className='data-view'>{JSON.stringify(v.status, null, 2)}</pre>
				</>
			)}
			{v.view === 'new' && <DeployForm />}
			{v.view === 'existing' && <DeploymentList />}
			{v.view === 'details' && <DeploymentDetails />}
		</section>
	);
}
