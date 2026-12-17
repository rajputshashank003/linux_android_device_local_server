// Records real UI motion (not stills) from the demo server for the film.
// Chrome's screencast frames are written at 3x while the page's animations run SLOW times slower (CDP
// Animation.setPlaybackRate) and every input is paced SLOW times slower too; frames_to_video.py then speeds the clip
// back up, which gives smooth 60 fps motion. Pointer moves and keystrokes are logged so the film draws its cursor where
// the real one was and plays one key sound per real keystroke.
// usage (from client/): SPEC=motion.spec.ts NODE_PATH=$PWD/node_modules npx playwright test -c ../video/capture/playwright.config.ts
// then: python3 ../video/capture/frames_to_video.py   → video/public/motion/<clip>.mp4 + <clip>.json
import { test, type BrowserContext, type CDPSession, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { openSheet, prepare_context, runInTerminal } from './harness';

const OUT = path.resolve(__dirname, '..', 'out', 'motion');
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null;
const SLOW = Number(process.env.SLOW ?? 12);
const DPR = 3;
const KEY_MS = 87.2; // a 16th note at the film's 172 BPM grid (one beat = 348.85 ms)

type Ev = { t: number; x: number; y: number; down: boolean };

class Recorder {
	private frames: number[] = [];
	private events: Ev[] = [];
	private keys: { t: number; key: string }[] = [];
	private clicks: { t: number; x: number; y: number; w: number; h: number; label: string }[] = [];
	private x = 0;
	private y = 0;
	private down = false;
	private stopped = false;
	// `drift`: time drag steps overran, taken out of every later timestamp (see lockstep)
	private drift = 0;
	private paused = false;
	private marks: Record<string, { x: number; y: number; w: number; h: number }> = {};
	private busy: Promise<void> = Promise.resolve();
	private cdp: CDPSession | null = null;
	private clipRect: { x: number; y: number; width: number; height: number; scale: number } | null = null;
	private loop: Promise<void> = Promise.resolve();
	private now() {
		return Date.now() / 1000 - this.drift;
	}
	private dir: string;
	constructor(
		private page: Page,
		readonly name: string,
	) {
		this.dir = path.join(OUT, name);
		fs.rmSync(this.dir, { recursive: true, force: true });
		fs.mkdirSync(this.dir, { recursive: true });
	}

	/** Captures frames in a loop with Page.captureScreenshot at clip.scale = DPR (the screencast only gives CSS-size
	 *  frames). Each frame is stamped with the moment its capture started, so it shows the page at that time. */
	async start(width: number, height: number) {
		const cdp = await this.page.context().newCDPSession(this.page);
		await cdp.send('Animation.enable');
		await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 / SLOW });
		this.log();
		this.cdp = cdp;
		this.clipRect = { x: 0, y: 0, width, height, scale: DPR };
		this.loop = (async () => {
			while (!this.stopped) {
				if (this.paused) {
					await new Promise((r) => setTimeout(r, 2));
					continue;
				}
				const stamp = Math.max(this.now(), (this.frames.at(-1) ?? 0) + 0.0001);
				this.busy = this.shot(stamp);
				await this.busy;
			}
		})();
	}

	private async shot(stamp: number) {
		const r = await this.cdp!.send('Page.captureScreenshot', { format: 'jpeg', quality: 88, optimizeForSpeed: true, clip: this.clipRect! }).catch(() => null);
		if (!r || this.stopped) return;
		fs.writeFileSync(path.join(this.dir, `${String(this.frames.length).padStart(5, '0')}.jpg`), Buffer.from(r.data, 'base64'));
		this.frames.push(stamp);
	}

	async stop() {
		this.stopped = true;
		await this.loop;
	}

	private log() {
		this.events.push({ t: this.now(), x: this.x, y: this.y, down: this.down });
	}

	private pause(ms: number) {
		return this.page.waitForTimeout(ms * SLOW);
	}

	/** Eased pointer move over `ms` of film time, logged every step. */
	async move(x: number, y: number, ms = 600) {
		const sx = this.x;
		const sy = this.y;
		// 8 ms steps: every step is a new frame of a drag, so clips played at up to 2x still get a new picture per 60 fps frame
		const steps = Math.max(1, Math.round(ms / 8));
		for (let i = 1; i <= steps; i++) {
			const t = i / steps;
			const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
			this.x = sx + (x - sx) * e;
			this.y = sy + (y - sy) * e;
			if (this.down) {
				await this.lockstep();
				continue;
			}
			await this.page.mouse.move(this.x, this.y);
			this.log();
			await this.pause(8);
		}
	}

	/** One 8 ms drag step: the capture loop pauses, the pointer moves, the page paints, and exactly one screenshot
	 *  is taken and stamped with the step's ideal time. Time the step overruns is `drift`, taken out of every later
	 *  timestamp, so a drag plays as one even picture per step. */
	private async lockstep() {
		const nominal = (8 * SLOW) / 1000;
		const start = Date.now() / 1000;
		const tv = Math.max(this.now(), (this.frames.at(-1) ?? 0) + 0.0001);
		this.paused = true;
		await this.busy;
		await this.page.mouse.move(this.x, this.y);
		await this.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
		this.events.push({ t: tv, x: this.x, y: this.y, down: this.down });
		await this.shot(tv);
		const spent = Date.now() / 1000 - start;
		if (spent > nominal) this.drift += spent - nominal;
		else await this.page.waitForTimeout((nominal - spent) * 1000);
		this.paused = false;
	}

	async press() {
		this.down = true;
		await this.page.mouse.down();
		this.log();
	}

	async release() {
		this.down = false;
		await this.page.mouse.up();
		this.log();
	}

	async click(x: number, y: number, ms = 600) {
		await this.move(x, y, ms);
		await this.pause(70);
		await this.press();
		await this.pause(80);
		await this.release();
	}

	/** Logs an element's box (CSS px) under a name, so the film can draw exactly around it (e.g. the phone's text box). */
	async mark(name: string, locator: ReturnType<Page['locator']>) {
		const box = await locator.boundingBox();
		if (box) this.marks[name] = { x: box.x, y: box.y, w: box.width, h: box.height };
	}

	async clickOn(locator: ReturnType<Page['locator']>, ms = 600, dx = 0.5, dy = 0.5) {
		const box = await locator.boundingBox();
		if (!box) throw new Error(`${this.name}: nothing to click`);
		const label = (await locator.getAttribute('aria-label').catch(() => null)) ?? '';
		await this.move(box.x + box.width * dx, box.y + box.height * dy, ms);
		await this.pause(70);
		// the button's box is logged so the film can draw over exactly that button (the send flourish)
		this.clicks.push({ t: this.now(), x: box.x, y: box.y, w: box.width, h: box.height, label });
		await this.press();
		await this.pause(80);
		await this.release();
	}

	/** Types one key per 16th note (film time) and logs each keystroke. */
	async type(text: string, keyMs = KEY_MS) {
		for (const ch of text) {
			await this.page.keyboard.type(ch);
			this.keys.push({ t: this.now(), key: ch });
			await this.pause(keyMs);
		}
	}

	async key(name: string) {
		await this.page.keyboard.press(name);
		this.keys.push({ t: this.now(), key: name });
	}

	async wait(ms: number) {
		const end = Date.now() + ms * SLOW;
		while (Date.now() < end) {
			this.log();
			await this.page.waitForTimeout(50);
		}
	}

	place(x: number, y: number) {
		this.x = x;
		this.y = y;
	}

	/** Seconds are film time: real recording time divided by SLOW. t0 is shared by clips recorded together. */
	save(t0: number) {
		this.stopped = true;
		const s = (t: number) => +((t - t0) / SLOW).toFixed(4);
		fs.writeFileSync(
			path.join(this.dir, 'timeline.json'),
			JSON.stringify({
				frames: this.frames.map(s),
				pointer: this.events.map((e) => ({ t: s(e.t), x: Math.round(e.x * 10) / 10, y: Math.round(e.y * 10) / 10, down: e.down })),
				keys: this.keys.map((k) => ({ t: s(k.t), key: k.key })),
				clicks: this.clicks.map((c) => ({ ...c, t: s(c.t) })),
				marks: this.marks,
			}),
		);
	}

	get firstFrame() {
		return this.frames[0] ?? this.now();
	}
}

/* Answers for the mocked Agentic ask (the real UI renders them; no model runs in the film). */
const ANSWERS: { match: RegExp; answer: string; sources: Record<string, unknown>[] }[] = [
	{
		match: /rent/i,
		answer: 'Rent is due **monthly, in advance**, on or before the **5th** of each month. The lease runs eleven months from 1 January 2026, and routine maintenance is yours; structural repairs stay with the owner.',
		sources: [{ path: 'Documents/Lease agreement.pdf', name: 'Lease agreement.pdf' }],
	},
	{
		match: /copy/i,
		answer: 'Today you copied three things:\n\n1. `ssh -p 8022 u0_a312@younode.local` (Commands)\n2. `github.com/rajputshashank003/younode` (Links)\n3. `bash run_myforever.sh` (Commands)',
		sources: [
			{ kind: 'clipboard', id: 1, folder: 'Commands', name: 'ssh -p 8022 u0_a312@younode.local' },
			{ kind: 'clipboard', id: 2, folder: 'Links', name: 'github.com/rajputshashank003/younode' },
		],
	},
	{
		match: /.*/,
		answer:
			"Here's today at a glance:\n\n**Shipped**\n- Frosted menu and the gliding tab bar\n- Terminal sheet no longer shows a gap on phones\n- The product is now **YouNode**\n\n**Today**\n1. Record the launch film\n2. Write the v1.0 release notes\n3. Test the hand-over restart on the phone",
		sources: [
			{ path: 'Notes/2026-12-17 standup.md', name: '2026-12-17 standup.md' },
			{ path: 'Notes/Launch checklist.md', name: 'Launch checklist.md' },
		],
	},
];
async function mockAsk(context: BrowserContext) {
	// The app reloads the conversation after an answer, so the asked turn is kept here and added to that reload.
	const asked = new Map<string, { question: string; hit: (typeof ANSWERS)[number] }>();
	// The demo has no PDF text extractor, so its PDFs are listed as not indexable; the film shows them as attachable.
	await context.route('**/api/agent/files', async (route) => {
		const res = await route.fetch();
		const body = await res.json();
		const now = Date.now() / 1000;
		const seeded = [
			['Lease agreement.pdf', 184_320, 30],
			['Invoice 1042.pdf', 52_224, 4],
			['Tax summary 2026.pdf', 96_256, 12],
			['Product roadmap 2027.pdf', 141_312, 0.6],
		].map(([name, size, age]) => ({ path: `Documents/${name}`, name, size, modified: now - Number(age) * 86400, indexable: true }));
		const items = body.items?.length ? body.items.map((f: { name: string }) => (/\.pdf$/i.test(f.name) ? { ...f, indexable: true } : f)) : seeded;
		await route.fulfill({ response: res, json: { ...body, items } });
	});
	await context.route('**/api/agentic/ask', async (route) => {
		const body = JSON.parse(route.request().postData() || '{}');
		const hit = ANSWERS.find((a) => a.match.test(String(body.question ?? ''))) ?? ANSWERS[ANSWERS.length - 1];
		await new Promise((r) => setTimeout(r, 450 * SLOW));
		asked.set(String(body.conversationId), { question: String(body.question ?? ''), hit });
		await route.fulfill({ json: { answer: hit.answer, sources: hit.sources, model: 'qwen25-05b-q4km', requestId: body.requestId } });
	});
	await context.route(/\/api\/conversations\/[^/?]+\?/, async (route) => {
		const id = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop() ?? '');
		const turn = asked.get(id);
		const res = await route.fetch();
		if (!turn) return route.fulfill({ response: res });
		const body = await res.json();
		const now = Date.now() / 1000;
		const messages = [
			...(body.messages ?? []).filter((m: { role: string }) => m.role !== 'user' && m.role !== 'assistant'),
			{ id: 9001, role: 'user', content: turn.question, created_at: now - 2 },
			{ id: 9002, role: 'assistant', content: turn.hit.answer, model: 'qwen25-05b-q4km', created_at: now, metadata: { sources: turn.hit.sources } },
		];
		await route.fulfill({ response: res, json: { ...body, messages } });
	});
}

type Side = { url: string; phone?: boolean };
type Clip = { name: string; pages: Side[]; caret?: boolean; run: (r: Recorder[], pages: Page[]) => Promise<void> };

const sep = async (page: Page) => {
	const box = await page.getByRole('separator').first().boundingBox();
	if (!box) throw new Error('no separator');
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
const rail = async (page: Page, label: RegExp) => {
	const box = await page.getByRole('button', { name: label }).first().boundingBox();
	if (!box) throw new Error(`no rail item ${label}`);
	return { x: box.x + Math.min(box.width / 2, 24), y: box.y + box.height / 2 };
};

const CLIPS: Clip[] = [
	{
		// Home: type into the ask bar, send it to Agentic as a draft, send, and the answer arrives with its sources.
		name: 'ask',
		pages: [{ url: '/home' }],
		caret: true,
		run: async ([r], [page]) => {
			r.place(1000, 700);
			await r.wait(400);
			await r.clickOn(page.getByRole('textbox').first(), 700, 0.3);
			await r.wait(250);
			await r.type('Summarize my notes from today');
			await r.wait(300);
			const send = page.locator('form button[type=submit], button[aria-label^="Send"], button[aria-label*="Ask"]').first();
			await r.clickOn(send, 500);
			await r.wait(1100);
			await r.clickOn(page.getByRole('button', { name: /^Send/ }).first(), 600);
			await r.wait(2600);
			await r.move(1250, 760, 600);
			await r.wait(800);
		},
	},
	{
		// Agentic: typing "@clip" opens the context menu; pick Commands, send, and the answer cites clipboard entries.
		name: 'mention',
		pages: [{ url: '/agentic' }],
		caret: true,
		run: async ([r], [page]) => {
			r.place(1100, 820);
			await r.wait(400);
			await r.clickOn(page.getByRole('textbox', { name: 'Message' }), 600, 0.3);
			await r.wait(200);
			await r.type('What did I copy today? @clip');
			await r.wait(900);
			const commands = page.getByRole('option', { name: /Commands/ }).or(page.getByRole('menuitem', { name: /Commands/ })).or(page.getByText('Clipboard · Commands'));
			await r.clickOn(commands.first(), 600);
			await r.wait(500);
			await r.clickOn(page.getByRole('button', { name: /^Send/ }).first(), 600);
			await r.wait(2600);
			await r.wait(600);
		},
	},
	{
		// Agentic: attach three PDFs from Shared with the paperclip, ask about the lease, and the answer cites it.
		name: 'kb',
		pages: [{ url: '/agentic' }],
		caret: true,
		run: async ([r], [page]) => {
			r.place(1100, 820);
			await r.wait(400);
			await r.clickOn(page.getByRole('button', { name: 'Attach shared files' }), 700);
			await r.wait(700);
			const dialog = page.getByRole('dialog', { name: 'Attach shared files' });
			for (const name of ['Lease agreement.pdf', 'Invoice 1042.pdf', 'Tax summary 2026.pdf']) {
				await r.clickOn(dialog.getByRole('button', { name: new RegExp(name.replace('.', '\\.')) }), 450);
				await r.wait(250);
			}
			await r.clickOn(page.getByRole('textbox', { name: 'Message' }), 600, 0.3);
			await r.wait(200);
			await r.type('When is rent due on my lease?');
			await r.wait(300);
			await r.clickOn(page.getByRole('button', { name: /^Send/ }).first(), 500);
			await r.wait(2700);
		},
	},
	{
		// Laptop saves text to the shared clipboard; the phone, polling, shows it moments later.
		name: 'clip',
		pages: [{ url: '/admin?section=clipboard' }, { url: '/admin?section=clipboard', phone: true }],
		caret: true,
		run: async ([r, rp], [page, phone]) => {
			r.place(900, 700);
			rp.place(300, 700);
			await r.wait(400);
			const box = page.getByRole('textbox', { name: 'Shared clipboard text' });
			await r.clickOn(box, 600, 0.4, 0.4);
			await r.key('Meta+A');
			await r.key('Backspace');
			await r.wait(150);
			await r.type('ssh -p 8022 u0_a312@younode.local');
			await r.wait(250);
			await r.clickOn(page.getByRole('button', { name: 'Save shared clipboard' }), 500);
			await r.wait(3400);
			await rp.mark('text', phone.getByRole('textbox', { name: 'Shared clipboard text' }));
			await phone.mouse.move(1, 1);
		},
	},
	{
		// Files, then Agentic slides in beside it, the divider is dragged, and the panel switches to Terminal.
		name: 'split',
		pages: [{ url: '/admin?path=Notes' }],
		caret: true,
		run: async ([r], [page]) => {
			r.place(760, 560);
			await r.wait(400);
			const agentic = await rail(page, /Open Agentic beside this page/);
			await r.move(agentic.x, agentic.y, 700);
			await r.wait(450);
			await r.click(agentic.x + 30, agentic.y, 200);
			await r.wait(1300);
			let s = await sep(page);
			await r.move(s.x, s.y, 650);
			await r.press();
			await r.move(s.x - 190, s.y + 6, 900);
			await r.wait(150);
			await r.move(s.x - 90, s.y + 4, 500);
			await r.release();
			await r.wait(450);
			const terminal = await rail(page, /Open Terminal beside this page/);
			await r.move(terminal.x, terminal.y, 650);
			await r.wait(300);
			await r.click(terminal.x + 30, terminal.y, 200);
			await r.wait(1800);
			s = await sep(page);
			await r.click(s.x + 260, 420, 500);
			await r.key('Control+L');
			await r.type('ls');
			await r.key('Enter');
			await r.wait(500);
			await r.type('uname -m');
			await r.key('Enter');
			await r.wait(900);
		},
	},
	{
		// Phone: the header button opens Terminal in a sheet, which is pulled up to full height.
		name: 'sheet',
		pages: [{ url: '/home', phone: true }],
		run: async ([r], [page]) => {
			r.place(330, 700);
			await r.wait(400);
			await r.clickOn(page.getByRole('button', { name: 'Open a tool beside this page' }), 600);
			await r.wait(450);
			await r.clickOn(page.getByRole('menuitem', { name: /^Terminal/ }).or(page.getByRole('button', { name: /^(Open )?Terminal/ })).last(), 450);
			await r.wait(1400);
			await runInTerminal(page, ['clear', 'ls'], 60 * SLOW);
			await r.wait(400);
			const grip = await page.locator('.tool-sheet-grip, [class*="sheet"] [class*="grip"], [class*="sheet-handle"]').first().boundingBox();
			const gx = grip ? grip.x + grip.width / 2 : 195;
			const gy = grip ? grip.y + grip.height / 2 : 430;
			await r.move(gx, gy, 600);
			await r.press();
			await r.move(gx, 90, 700);
			await r.release();
			await r.wait(1000);
		},
	},
];

for (const clip of CLIPS) {
	if (ONLY && !ONLY.has(clip.name)) continue;
	test(`motion ${clip.name}`, async ({ browser }) => {
		test.setTimeout(600_000);
		const pages: Page[] = [];
		if (clip.name === 'clip') {
			// The phone must visibly receive new text, so the shared clipboard starts on something else.
			const res = await fetch('http://127.0.0.1:5175/api/clipboard', {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json', Authorization: `Basic ${Buffer.from('admin:demo-film-local-only').toString('base64')}` },
				body: JSON.stringify({ text: 'Pick up the hand-over restart after the launch film.' }),
			});
			if (!res.ok) throw new Error(`clipboard reset failed (${res.status})`);
		}
		const recs: Recorder[] = [];
		const contexts: BrowserContext[] = [];
		for (const [i, side] of clip.pages.entries()) {
			const viewport = side.phone ? { width: 390, height: 844 } : { width: 1440, height: 900 };
			const context = await browser.newContext({
				viewport,
				deviceScaleFactor: DPR,
				isMobile: Boolean(side.phone),
				hasTouch: Boolean(side.phone),
				colorScheme: 'dark',
				// every clip must show the same Home greeting ('Working late' is before 05:00): TZ_ID picks the zone
				timezoneId: process.env.TZ_ID ?? 'UTC',
				httpCredentials: { username: 'admin', password: 'demo-film-local-only' },
			});
			context.setDefaultTimeout(20_000);
			await prepare_context(context, 'dark');
			// vite preview (DEMO_BUILD) does not rewrite the app's routes the way the dev server does: serve admin.html for them.
			await context.route(/\/(home|agentic|host|dev)(\?|$)/, (route) =>
				route.request().resourceType() === 'document' ? route.continue({ url: route.request().url().replace(/\/(home|agentic|host|dev)(?=\?|$)/, '/admin.html') }) : route.fallback(),
			);
			// No red spell-check underlines in the film: spellcheck is off on the page and on every field added later.
			await context.addInitScript(() => {
				const off = () => document.querySelectorAll('input, textarea, [contenteditable]').forEach((el) => el.setAttribute('spellcheck', 'false'));
				document.addEventListener('DOMContentLoaded', () => {
					document.documentElement.setAttribute('spellcheck', 'false');
					off();
					new MutationObserver(off).observe(document.body, { childList: true, subtree: true });
				});
			});
			// One clock for the whole page. CDP slows CSS and Web Animations SLOW times; this slows the page's JS time
			// the same way (timers, Date, performance.now, animation-frame timestamps), so JS-driven UI such as the Home
			// ask bar's rotating placeholder, "Thinking" dots or polling runs at its real speed in the film, not 12x.
			await context.addInitScript((slow: number) => {
				const realPerf = performance.now.bind(performance);
				const realNow = Date.now;
				const p0 = realPerf();
				const d0 = realNow();
				const now = () => d0 + (realNow() - d0) / slow;
				performance.now = () => p0 + (realPerf() - p0) / slow;
				const RealDate = Date;
				class SlowDate extends RealDate {
					constructor(...args: unknown[]) {
						if (args.length) super(...(args as [number]));
						else super(now());
					}
					static now() {
						return now();
					}
				}
				window.Date = SlowDate as DateConstructor;
				const realTimeout = window.setTimeout.bind(window);
				const realInterval = window.setInterval.bind(window);
				window.setTimeout = ((fn: TimerHandler, ms = 0, ...rest: unknown[]) => realTimeout(fn, (Number(ms) || 0) * slow, ...rest)) as typeof window.setTimeout;
				window.setInterval = ((fn: TimerHandler, ms = 0, ...rest: unknown[]) => realInterval(fn, (Number(ms) || 0) * slow, ...rest)) as typeof window.setInterval;
				const realRaf = window.requestAnimationFrame.bind(window);
				window.requestAnimationFrame = (cb: FrameRequestCallback) => realRaf((t) => cb(p0 + (t - p0) / slow));
			}, SLOW);
			await mockAsk(context);
			const page = await context.newPage();
			if (process.env.DEBUG) page.on('response', (res) => /\/api\/(agentic|jobs|conversations)/.test(res.url()) && console.log(res.status(), res.request().method(), res.url().slice(0, 90)));
			await page.goto(side.url);
			await page.waitForLoadState('networkidle').catch(() => undefined);
			await page.waitForTimeout(1500 + 300 * SLOW); // entrance timers run slowed too
			if (!clip.caret) await page.addStyleTag({ content: '*{caret-color:transparent!important}' });
			contexts.push(context);
			pages.push(page);
			recs.push(new Recorder(page, clip.pages.length > 1 ? `${clip.name}-${side.phone ? 'phone' : 'desktop'}` : clip.name));
			void i;
		}
		for (const [i, rec] of recs.entries()) {
			const side = clip.pages[i];
			await rec.start(side.phone ? 390 : 1440, side.phone ? 844 : 900);
		}
		await clip.run(recs, pages);
		for (const r of recs) await r.stop();
		const t0 = Math.min(...recs.map((r) => r.firstFrame));
		recs.forEach((r) => r.save(t0));
		for (const c of contexts) await c.close();
	});
}

// kept for clips that need it
void openSheet;
