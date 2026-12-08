import { inferName } from '../HostingOverview/common/helpers';

export type DeployKind = 'oci' | 'node-source';
export type EnvRow = { id: number; key: string; value: string };
export type Visibility = 'private' | 'public';

export type FormValues = {
	kind: DeployKind;
	name: string;
	image: string;
	owner: string;
	repository: string;
	branch: string;
	port: string;
	healthPath: string;
	command: string;
	env: EnvRow[];
	visibility: Visibility;
};

export type FieldErrors = Partial<Record<string, string>>;

export const NODE_DEFAULT_PORT = 8080;
export const MAX_ENV = 32;

// Mirrors hosting.py IMAGE_RE / ENV_KEY_RE / _validate_source_spec so users see problems before submitting.
const IMAGE_RE = /^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,255}$/;
const ENV_KEY_RE = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;
const OWNER_RE = /^[A-Za-z0-9-]{1,39}$/;
const REPO_RE = /^[A-Za-z0-9._-]{1,100}$/;
const BRANCH_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$/;

export const initialValues = (): FormValues => ({
	kind: 'oci',
	name: '',
	image: '',
	owner: '',
	repository: '',
	branch: 'main',
	port: '',
	healthPath: '/',
	command: '',
	env: [{ id: 1, key: '', value: '' }],
	visibility: 'private',
});

function validateImage(image: string): string | undefined {
	const value = image.trim();
	if (!value) return 'Enter an image reference, for example nginx:alpine.';
	if (!IMAGE_RE.test(value) || value.startsWith('-') || value.includes('..') || /[:@]$/.test(value))
		return 'Enter a valid OCI/Docker image reference, for example nginx:alpine.';
	if (value.includes('@') && !/@sha256:[a-fA-F0-9]{64}$/.test(value)) return 'Only sha256 digests are accepted after @.';
	return undefined;
}

function validatePort(kind: DeployKind, raw: string): string | undefined {
	const value = raw.trim();
	if (!value) return undefined;
	const port = Number(value);
	const min = kind === 'node-source' ? 1024 : 1;
	if (!Number.isInteger(port) || port < min || port > 65535)
		return kind === 'node-source'
			? 'Node.js apps must use a non-privileged port from 1024 to 65535.'
			: 'Port must be a whole number from 1 to 65535.';
	return undefined;
}

/** Parses the command override. Blank → []. */
export function parseCommand(raw: string): { command: string[]; error?: string } {
	const value = raw.trim();
	if (!value) return { command: [] };
	try {
		const parsed: unknown = JSON.parse(value);
		if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== 'string'))
			return { command: [], error: 'Command must be a JSON array of strings, e.g. ["node", "server.js"].' };
		if (parsed.length > 64) return { command: [], error: 'Command can have at most 64 arguments.' };
		return { command: parsed as string[] };
	} catch {
		return { command: [], error: 'Command is not valid JSON. Use an array like ["node", "server.js"].' };
	}
}

/** Key/value rows → the `environment` object the server expects. Fully blank rows are ignored. */
export function envToObject(rows: EnvRow[]): Record<string, string> {
	const environment: Record<string, string> = {};
	for (const row of rows) if (row.key.trim()) environment[row.key.trim()] = row.value;
	return environment;
}

export function validate(values: FormValues): FieldErrors {
	const errors: FieldErrors = {};
	const node = values.kind === 'node-source';
	if (node) {
		if (!OWNER_RE.test(values.owner.trim())) errors.owner = 'Enter a valid GitHub owner (letters, digits, hyphens).';
		const repo = values.repository.trim();
		if (!REPO_RE.test(repo) || repo === '.' || repo === '..') errors.repository = 'Enter a valid repository name.';
		const branch = values.branch.trim() || 'main';
		if (!BRANCH_RE.test(branch) || branch.includes('..') || branch.includes('//') || /[/.]$/.test(branch))
			errors.branch = 'Enter a valid Git branch name.';
	} else {
		const image = validateImage(values.image);
		if (image) errors.image = image;
		const command = parseCommand(values.command).error;
		if (command) errors.command = command;
	}
	const port = validatePort(values.kind, values.port);
	if (port) errors.port = port;
	const health = values.healthPath.trim();
	if (!health.startsWith('/') || health.length > 512 || /\s/.test(health))
		errors.healthPath = 'Health path must be a URL path beginning with /, without spaces.';
	const used = new Set<string>();
	const filled = values.env.filter((row) => row.key.trim() || row.value);
	if (filled.length > MAX_ENV) errors.env = `At most ${MAX_ENV} environment variables are allowed.`;
	for (const row of filled) {
		const key = row.key.trim();
		if (!ENV_KEY_RE.test(key)) errors[`env.${row.id}`] = key ? 'Use letters, digits and _ (not starting with a digit).' : 'Enter a name.';
		else if (used.has(key)) errors[`env.${row.id}`] = `${key} is defined twice.`;
		used.add(key);
	}
	return errors;
}

/** Builds the request body for `/api/hosting/apps` (OCI) or `/api/hosting/source` (Node.js). */
export function buildPayload(values: FormValues): Record<string, unknown> {
	const node = values.kind === 'node-source';
	const name = values.name.trim() || inferName(values.kind, values.image, values.repository);
	const port = values.port.trim() ? Number(values.port) : null;
	const base = {
		name,
		healthPath: values.healthPath.trim() || '/',
		environment: envToObject(values.env),
		public: values.visibility === 'public',
	};
	if (node)
		return {
			...base,
			owner: values.owner.trim(),
			repository: values.repository.trim(),
			branch: values.branch.trim() || 'main',
			containerPort: port ?? NODE_DEFAULT_PORT,
		};
	return { ...base, image: values.image.trim(), containerPort: port, command: parseCommand(values.command).command };
}
