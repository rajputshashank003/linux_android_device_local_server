// Captures the real YouNode UI (from demo_server.py) at 3x, in dark and light, for the launch film.
// Only values a phone would report but this Mac cannot (health numbers, PRoot hosting, an installed local model)
// are filled in through route interception; everything else is the real server and real seeded data.
// usage: see video/capture/README.md
import { test, type Page } from '@playwright/test';
import { openSheet, prepare_context, runInTerminal } from './harness';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve(__dirname, '..', 'public', 'ui');
const THEMES = (process.env.THEMES ?? 'dark,light').split(',') as Array<'dark' | 'light'>;
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null;

type Shot = { name: string; url: string; phone?: boolean; ready?: string; storage?: Record<string, string>; prepare?: (page: Page) => Promise<void> };

/** A tool open beside the page (AppShell side panel; a half-height sheet on phones). */
const beside = (tool: string, path: string, size = 600): Record<string, string> => ({
	'myforever-tool-panel': JSON.stringify({ tool, side: 'end', path }),
	'myforever-tool-panel-size': JSON.stringify({ size, collapsed: false }),
});

const openByText = (text: string) => async (page: Page) => {
	await page.getByText(text, { exact: true }).first().click();
};

const SHOTS: Shot[] = [
	{ name: 'home', url: '/home', ready: 'Up 3 d 4 h' },
	{ name: 'files', url: '/admin' },
	{ name: 'files-notes', url: '/admin?path=Notes', ready: 'Launch checklist.md' },
	{ name: 'files-photos', url: '/admin?path=Photos%2FFavourites', prepare: async (page) => page.evaluate(() => localStorage.setItem('myforever-files-view', 'grid')).then(() => page.reload()) },
	{ name: 'preview-pdf', url: '/admin?path=Documents', prepare: openByText('Product roadmap 2027.pdf') },
	{ name: 'preview-photo', url: '/admin?path=Photos%2FFavourites', prepare: openByText('Fjord.jpg') },
	{ name: 'clipboard', url: '/admin?section=clipboard' },
	{ name: 'agentic', url: '/agentic', prepare: openByText('Summarize my notes from today') },
	{ name: 'agentic-empty', url: '/agentic' },
	{ name: 'hosting', url: '/host', ready: 'uptime-kuma' },
	{ name: 'hosting-new', url: '/host/new' },
	{ name: 'deployed', url: '/deployed/6f1c2a9e4b7d40c58a3e91d2f0b6c7a4', ready: 'younode-site' },
	{ name: 'logs', url: '/admin?section=logs' },
	{ name: 'health', url: '/admin?section=health', ready: '76h 12m' },
	{ name: 'dev', url: '/dev', prepare: async (page) => runInTerminal(page, ['ls', 'python3 --version', 'uname -m']) },
	{ name: 'split-files-agentic', url: '/admin?path=Notes', storage: beside('agentic', '/agentic', 640) },
	{ name: 'split-home-terminal', url: '/home', storage: beside('terminal', '/dev', 620), prepare: async (page) => runInTerminal(page, ['ls', 'uname -m']) },
	{ name: 'split-agentic-clipboard', url: '/agentic', storage: beside('tools', '/admin?section=clipboard', 640), prepare: openByText('Summarize my notes from today') },
	{ name: 'split-hosting-terminal', url: '/host', storage: beside('terminal', '/dev', 600), prepare: async (page) => runInTerminal(page, ['ls']) },
	{ name: 'dev-split', url: '/dev', prepare: async (page) => { await page.getByRole('button', { name: /split terminal/i }).first().click(); await page.waitForTimeout(1500); await runInTerminal(page, ['ls']); } },
	{ name: 'agentic-mention', url: '/agentic', prepare: async (page) => { await page.getByRole('textbox').first().click(); await page.keyboard.type('What did I copy today? @clip', { delay: 20 }); } },
	{ name: 'agent-kb', url: '/admin?section=agent', ready: 'Shared files', prepare: async (page) => { await page.getByRole('button', { name: 'PDFs', exact: true }).click(); await page.getByText('Local AI', { exact: true }).first().click({ timeout: 2000 }).catch(() => undefined); await page.waitForTimeout(600); const boxes = page.locator('.agent-file-list input[type=checkbox], .agent-file-list [role=checkbox]'); for (let k = 0; k < Math.min(4, await boxes.count()); k++) await boxes.nth(k).click({ timeout: 2000 }).catch(() => undefined); await page.waitForTimeout(500); } },
	{ name: 'phone-home', url: '/home', phone: true, ready: 'Up 3 d 4 h' },
	{ name: 'phone-clipboard', url: '/admin?section=clipboard', phone: true },
	{ name: 'phone-sheet-terminal', url: '/home', phone: true, prepare: async (page) => { await openSheet(page, 'Terminal'); await runInTerminal(page, ['ls', 'uname -m']); } },
	{ name: 'phone-sheet-agentic', url: '/admin?path=Notes', phone: true, prepare: async (page) => openSheet(page, 'Agentic') },
	{ name: 'phone-files', url: '/admin', phone: true },
	{ name: 'phone-agentic', url: '/agentic', phone: true, prepare: async (page) => { await page.getByRole('button', { name: 'History' }).click(); await page.waitForTimeout(600); await openByText('Summarize my notes from today')(page); } },
	{ name: 'phone-hosting', url: '/host', phone: true },
	{ name: 'phone-dev', url: '/dev', phone: true, prepare: async (page) => runInTerminal(page, ['ls', 'uname -m']) },
];

for (const theme of THEMES) {
	for (const shot of SHOTS) {
		if (ONLY && !ONLY.has(shot.name)) continue;
		test(`${shot.name} ${theme}`, async ({ browser }) => {
			const context = await browser.newContext({
				viewport: shot.phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
				deviceScaleFactor: 3,
				isMobile: Boolean(shot.phone),
				hasTouch: Boolean(shot.phone),
				colorScheme: theme,
				httpCredentials: { username: 'admin', password: 'demo-film-local-only' },
			});
			await prepare_context(context, theme);
			if (shot.storage) await context.addInitScript((entries) => Object.entries(entries).forEach(([key, value]) => localStorage.setItem(key, value)), shot.storage);
			const page = await context.newPage();
			await page.goto(shot.url);
			await page.waitForLoadState('networkidle').catch(() => undefined);
			if (shot.ready) await page.getByText(shot.ready).first().waitFor({ timeout: 20_000 });
			await page.waitForTimeout(900);
			if (shot.prepare) {
				await shot.prepare(page);
				await page.waitForLoadState('networkidle').catch(() => undefined);
				await page.waitForTimeout(1200);
			}
			await page.addStyleTag({ content: '*{caret-color:transparent!important}' });
			await page.mouse.move(shot.phone ? 380 : 1430, shot.phone ? 830 : 890);
			await page.waitForTimeout(400);
			fs.mkdirSync(OUT, { recursive: true });
			await page.screenshot({ path: path.join(OUT, `${shot.name}-${theme}.png`) });
			await context.close();
		});
	}
}
