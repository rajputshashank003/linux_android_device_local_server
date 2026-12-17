// Shared by capture.spec.ts and motion.spec.ts: phone-only values (health, PRoot hosting, an installed local model) via route
// interception, and the page set-up every capture uses.
import type { BrowserContext, Page, Route } from '@playwright/test';

export const OWNER = 'younode-demo-owner-0000000000000000000000';
const GB = 1024 ** 3;
const hour = 3600;
const apps = [
	{
		id: '6f1c2a9e4b7d40c58a3e91d2f0b6c7a4', name: 'younode-site', image_reference: 'github:rajputshashank003/younode-site#main', host_port: 41001, container_port: 3000,
		health_path: '/', status: 'running', error: '', public: true, publicationConfigured: true, publicUrl: 'https://apps.costop.in/hosted/6f1c2a9e4b7d40c58a3e91d2f0b6c7a4/',
		route: '/hosted/6f1c2a9e4b7d40c58a3e91d2f0b6c7a4/', environmentKeys: [], running: true, deploymentType: 'node-source', runtimeBackend: 'Termux Node.js',
		executionMode: 'Direct ARM Termux process; not container-isolated', hostArchitecture: 'arm64', imageArchitecture: 'arm64', architectureCompatible: true,
		source: { provider: 'GitHub', owner: 'rajputshashank003', repository: 'younode-site', branch: 'main' }, unsupportedRequirements: [], job: null,
	},
	{
		id: '2b8e5d1f7a3c4e9b80d6f2a1c5e7b934', name: 'uptime-kuma', image_reference: 'docker.io/louislam/uptime-kuma:1', host_port: 41002, container_port: 3001,
		health_path: '/', status: 'running', error: '', public: false, publicationConfigured: true, publicUrl: null, route: '/hosted/2b8e5d1f7a3c4e9b80d6f2a1c5e7b934/',
		environmentKeys: ['TZ'], running: true, deploymentType: 'oci-image', runtimeBackend: 'PRoot-Distro OCI', executionMode: 'PRoot user-space execution; not Docker Engine',
		hostArchitecture: 'arm64', imageArchitecture: 'arm64', architectureCompatible: true, unsupportedRequirements: [], job: null,
	},
	{
		id: '9d4a7c2e1f8b46a3b5c0e9d7f2a1b6c8', name: 'docs', image_reference: 'docker.io/library/nginx:alpine', host_port: 41003, container_port: 80, health_path: '/', status: 'running',
		error: '', public: false, publicationConfigured: true, publicUrl: null, route: '/hosted/9d4a7c2e1f8b46a3b5c0e9d7f2a1b6c8/', environmentKeys: [], running: true, deploymentType: 'oci-image',
		runtimeBackend: 'PRoot-Distro OCI', executionMode: 'PRoot user-space execution; not Docker Engine', hostArchitecture: 'arm64', imageArchitecture: 'arm64',
		architectureCompatible: true, unsupportedRequirements: [], job: null,
	},
].map((app, i) => ({ ...app, created_at: Date.now() / 1000 - (5 - i) * 86400, updated_at: Date.now() / 1000 - i * hour }));

const appLogs = `> younode-site@1.0.0 start
> node server.js
Listening on http://127.0.0.1:3000
GET / 200 4 ms
GET /style.css 200 1 ms
GET / 200 3 ms
`;

async function patchJson(route: Route, patch: (body: Record<string, any>) => Record<string, any>): Promise<void> {
	const response = await route.fetch();
	const body = (await response.json()) as Record<string, any>;
	await route.fulfill({ response, json: patch(body) });
}

export async function mock(context: BrowserContext): Promise<void> {
	await context.route(/\/api\/health(\?.*)?$/, (route) =>
		patchJson(route, (body) => ({
			...body,
			overall: 'healthy',
			application: { ...(body.application ?? {}), state: 'running', uptimeSeconds: 3 * 86400 + 4 * hour + 12 * 60 },
			api: { ...(body.api ?? {}), state: 'ok', responseTimeMs: 14 },
			tunnel: { ...(body.tunnel ?? {}), state: 'connected', readyConnections: 4 },
			model: { ...(body.model ?? {}), state: 'loaded', activeModel: 'Qwen2.5 0.5B Instruct' },
			resources: {
				...(body.resources ?? {}),
				cpuPercent: 12, systemCpuPercent: 12, processCpuPercent: 3,
				memoryTotalBytes: 8 * GB, memoryAvailableBytes: 3.4 * GB, memoryUsedBytes: 4.6 * GB, memoryAvailablePercent: 42.5,
				processRssBytes: 96 * 1024 ** 2,
				storage: { ...(body.resources?.storage ?? {}), state: 'ok', totalBytes: 128 * GB, usedBytes: 49 * GB, freeBytes: 79 * GB, usedPercent: 38 },
			},
		})),
	);
	await context.route(/\/api\/hosting\/status$/, (route) =>
		patchJson(route, (body) => ({
			...body,
			available: true,
			runtime: { ...(body.runtime ?? {}), name: 'proot-distro', available: true, initialized: true, version: '4.18.0', architecture: 'arm64', termux: true,
				oci_image_support: 'VERIFIED', message: 'PRoot-Distro is ready.' },
			nodeSource: { available: true, version: 'v22.11.0', architecture: 'arm64', message: 'Node.js is ready.' },
			backends: (body.backends ?? []).map((backend: any) => (backend.id === 'proot-oci' ? { ...backend, status: 'AVAILABLE', details: 'PRoot-Distro is installed and initialized.' } : backend)),
			publicPublishingAvailable: true, publicPublishingMessage: null,
			resources: { memoryTotalBytes: 8 * GB, memoryAvailableBytes: 3.4 * GB, storageTotalBytes: 128 * GB, storageFreeBytes: 79 * GB, activeDeployments: 3, warnings: [] },
			storageFreeBytes: 79 * GB,
		})),
	);
	await context.route(/\/api\/hosting\/apps$/, (route) =>
		route.request().method() === 'GET' ? route.fulfill({ json: { apps } }) : route.fallback(),
	);
	await context.route(/\/api\/hosting\/apps\/([^/?]+)\/logs$/, (route) => route.fulfill({ json: { appId: '6f1c2a9e4b7d40c58a3e91d2f0b6c7a4', logs: appLogs, updatedAt: Date.now() / 1000 } }));
	await context.route(/\/api\/hosting\/apps\/([^/?]+)$/, (route) => {
		const id = decodeURIComponent(route.request().url().split('/').pop() ?? '');
		const app = apps.find((entry) => entry.id === id);
		return app ? route.fulfill({ json: { ...app, logs: appLogs } }) : route.fallback();
	});
	await context.route(/\/api\/local-ai\/status/, (route) =>
		patchJson(route, (body) => {
			// The app's default local model, shown as downloaded and loaded (as on the phone).
			const active = body.model?.id;
			const models = (body.models ?? []).map((model: any) => ({ ...model, installed: model.id === active, loaded: model.id === active }));
			const model = { ...body.model, installed: true, loaded: true };
			return { ...body, engineAvailable: true, engineVersion: 'b4120', installed: true, loaded: true, inferenceReady: true, activeModel: active, model, models };
		}),
	);
	await context.route(/\/api\/logs(\?.*)?$/, (route) =>
		patchJson(route, (body) => ({ ...body, events: (body.events ?? []).filter((event: any) => event.details?.http_status !== 401) })),
	);
	await context.route(/\/api\/agentic\/metrics\/memory$/, (route) =>
		patchJson(route, (body) => ({
			...body,
			system: { ...(body.system ?? {}), totalBytes: 8 * GB, usedBytes: 4.6 * GB, availableBytes: 3.4 * GB, usagePercent: 57.5 },
			process: { ...(body.process ?? {}), rssBytes: 96 * 1024 ** 2, cpuPercent: 3 },
			model: { ...(body.model ?? {}), loaded: true, memoryBytes: 540 * 1024 ** 2 },
		})),
	);
}


/** Theme, owner, local provider and the xterm WebGL workaround, before any page script runs. */
export async function prepare_context(context: BrowserContext, theme: 'dark' | 'light'): Promise<void> {
	await context.addInitScript(
		([owner, mode]) => {
			localStorage.setItem('myforever-theme', mode);
			localStorage.setItem('myforever-conversation-owner', owner);
			localStorage.setItem('myforever-agentic-provider', 'local');
			// xterm's WebGL canvas comes out blank in headless screenshots; without WebGL2 it uses its DOM renderer.
			const original = HTMLCanvasElement.prototype.getContext;
			(HTMLCanvasElement.prototype as any).getContext = function (type: string, ...rest: unknown[]) {
				return type === 'webgl2' ? null : (original as any).call(this, type, ...rest);
			};
		},
		[OWNER, theme],
	);
	await mock(context);
}

/** Phones: the header button opens a tool in a half-height sheet over the page. */
export async function openSheet(page: Page, tool: string): Promise<void> {
	await page.getByRole('button', { name: 'Open a tool beside this page' }).click();
	await page.waitForTimeout(400);
	await page.getByRole('menuitem', { name: new RegExp(`^${tool}`) }).or(page.getByRole('button', { name: new RegExp(`^(Open )?${tool}`) })).last().click();
	await page.waitForTimeout(1200);
}

export async function runInTerminal(page: Page, commands: string[], delay = 8): Promise<void> {
	const term = page.locator('.xterm-helper-textarea').first();
	await term.waitFor({ state: 'attached', timeout: 15_000 }).catch(() => undefined);
	if (!(await term.count())) return;
	await page.waitForTimeout(1200);
	await term.focus();
	await page.keyboard.press('Control+L'); // the demo shell may be reattached with earlier output
	for (const command of commands) {
		await page.keyboard.type(command, { delay });
		await page.keyboard.press('Enter');
		await page.waitForTimeout(500);
	}
}
