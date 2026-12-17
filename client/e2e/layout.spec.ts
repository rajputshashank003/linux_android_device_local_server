import { test, expect, type Page } from '@playwright/test';

// Layout regressions found in manual QA: pages scrolling sideways on phones, the tool drawer collapsing to zero
// height, the bottom tab bar hiding whenever a field (the terminal's input) had focus, and popovers running off the screen.
const PAGES = ['/home', '/admin', '/admin?section=clipboard', '/admin?section=logs', '/agentic', '/dev', '/host'];

// How far the page scrolls sideways, plus the widest element sticking out, so a failure names its culprit.
const sideways = (page: Page) =>
	page.evaluate(() => {
		const vw = document.documentElement.clientWidth;
		let culprit = '';
		let right = vw;
		// Inside a sideways scroller (a tab strip, a code block) an element may extend past the edge: that's fine.
		const clipped = (el: Element) => {
			for (let parent = el.parentElement; parent && parent !== document.body; parent = parent.parentElement)
				if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(parent).overflowX)) return true;
			return false;
		};
		for (const el of document.querySelectorAll('body *')) {
			const r = el.getBoundingClientRect();
			if (r.right > right + 1 && !clipped(el)) {
				right = r.right;
				culprit = `${el.tagName.toLowerCase()}.${String(el.className).split(' ').slice(0, 2).join('.')} in .${String(el.parentElement?.className).split(' ')[0]} "${(el.textContent ?? '').trim().slice(0, 40)}" ${Math.round(r.width)}px`;
			}
		}
		return { over: document.documentElement.scrollWidth - vw, culprit };
	});

for (const width of [320, 390]) {
	test.describe(`phone ${width}px`, () => {
		test.use({ viewport: { width, height: 760 }, hasTouch: true });

		test('no page scrolls sideways', async ({ page }) => {
			for (const path of PAGES) {
				await page.goto(path);
				await page.waitForLoadState('networkidle');
				// Re-checked for a moment: the dev server compiles a section's stylesheet on its first visit, so the page
				// can be wide for a frame before it lands. Only an overflow that lasts fails.
				let culprit = '';
				await expect
					.poll(
						async () => {
							const result = await sideways(page);
							culprit = result.culprit;
							return result.over;
						},
						{ timeout: 3000, message: `${path} scrolls sideways` },
					)
					.toBeLessThanOrEqual(1)
					.catch((error: Error) => {
						throw new Error(`${error.message}\nwidest element: ${culprit}`);
					});
			}
		});

		test('the tool drawer has a full-height surface', async ({ page }) => {
			await page.goto('/home');
			await page.getByRole('button', { name: 'Open a tool beside this page' }).click();
			const drawer = page.locator(".tool-rail[data-variant='drawer']");
			await expect(drawer).toBeVisible();
			const box = await drawer.boundingBox();
			expect(box?.height ?? 0).toBeGreaterThan(500);
		});

		test('the tab bar stays while a field has focus but no keyboard is up, and navigates away', async ({ page }) => {
			// Focus alone (the terminal's input is always focused) must not hide the bar; only an on-screen keyboard may.
			await page.goto('/agentic');
			const field = page.getByRole('textbox', { name: 'Message' });
			await field.focus();
			await expect(field).toBeFocused();
			await page.waitForTimeout(400); // past the bar's hide transition
			const bar = page.getByRole('navigation', { name: 'Primary' });
			expect(await bar.getAttribute('data-hidden')).toBeNull();
			await bar.getByRole('link', { name: 'Home' }).click();
			await expect(page).toHaveURL(/\/home$/);
		});

		test('the model menu and the @ menu stay on screen', async ({ page }) => {
			await page.goto('/agentic');
			await page.locator('.agentic-model-pill').first().click();
			const menu = await page.locator('.agentic-models').boundingBox();
			expect(menu).not.toBeNull();
			expect(menu!.x).toBeGreaterThanOrEqual(0);
			expect(menu!.y).toBeGreaterThanOrEqual(0);
			expect(menu!.x + menu!.width).toBeLessThanOrEqual(width);
			await page.keyboard.press('Escape');
			expect((await sideways(page)).over).toBeLessThanOrEqual(1);
		});
	});
}

// UI polish pass: glass menu, the agentic Ask bar, the terminal sheet's pull-up and the gliding tab highlight.
for (const width of [320, 390]) {
	test.describe(`phone ${width}px, overlays and motion`, () => {
		test.use({ viewport: { width, height: 760 }, hasTouch: true });

		test('the menu is frosted glass and stays on screen', async ({ page }) => {
			await page.goto('/home');
			await page.getByRole('button', { name: 'Open menu' }).click();
			const panel = page.getByRole('menu', { name: 'YouNode menu' });
			await expect(panel).toBeVisible();
			await page.waitForTimeout(350); // past the open animation
			const box = await panel.boundingBox();
			expect(box!.x).toBeGreaterThanOrEqual(0);
			expect(box!.x + box!.width).toBeLessThanOrEqual(width);
			const filter = await panel.evaluate(
				(el) => getComputedStyle(el).backdropFilter || getComputedStyle(el).getPropertyValue('-webkit-backdrop-filter'),
			);
			expect(filter).toContain('blur');
			// The header itself must not be a backdrop root, or the menu could only blur the header.
			expect(await page.locator('.app-header').evaluate((el) => getComputedStyle(el).backdropFilter)).toBe('none');
		});

		test('the Ask bar opens Agentic with the prompt as an unsent draft', async ({ page }) => {
			await page.goto('/home');
			await page.getByRole('button', { name: 'Explain an error' }).click();
			const field = page.getByRole('textbox', { name: 'Ask the agent' });
			await field.pressSequentially('TypeError x is undefined');
			await field.press('Enter');
			await expect(page).toHaveURL(/\/agentic$/);
			const message = page.getByRole('textbox', { name: 'Message' });
			await expect(message).toHaveValue('Explain this error and how to fix it: TypeError x is undefined');
			await expect(message).toBeFocused();
			expect(await page.evaluate(() => sessionStorage.getItem('myforever-agentic-draft'))).toBeNull();
			expect(page.url()).not.toContain('TypeError');
		});

		test('pulling the terminal sheet up never uncovers the page below it', async ({ page }) => {
			await page.goto('/home');
			await page.getByRole('button', { name: 'Open a tool beside this page' }).click();
			await page.getByRole('button', { name: 'Open Terminal beside this page' }).click();
			const grab = page.locator('.sheet-grab');
			await expect(grab).toBeVisible();
			await page.waitForTimeout(400);
			const box = (await grab.boundingBox())!;
			await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
			await page.mouse.down();
			for (let step = 1; step <= 8; step += 1) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - step * 15);
			const state = await page.evaluate(() => {
				const sheet = document.querySelector('.sheet')!;
				const below = parseFloat(getComputedStyle(sheet, '::after').height);
				const backdrop = document.querySelector('.sheet-backdrop');
				return {
					bottom: sheet.getBoundingClientRect().bottom,
					below,
					viewport: window.innerHeight,
					backdrop: backdrop ? Number(getComputedStyle(backdrop).opacity) : 0,
				};
			});
			expect(state.bottom).toBeLessThan(state.viewport); // the sheet did lift
			expect(state.bottom + state.below).toBeGreaterThanOrEqual(state.viewport); // its surface still reaches the bottom
			expect(state.backdrop).toBeGreaterThan(0); // the page behind dims as it rises
			await page.mouse.up();
			await expect(page.locator('.sheet')).toHaveAttribute('data-snap', 'full');
			await expect(page.locator('.sheet-scrim')).toBeVisible();
		});

		test('the tab bar highlight glides onto the current icon', async ({ page }) => {
			await page.goto('/home');
			const bar = page.getByRole('navigation', { name: 'Primary' });
			await bar.getByRole('link', { name: 'Hosting' }).click();
			await expect(page).toHaveURL(/\/host$/);
			await page.waitForTimeout(700); // past the 460 ms glide
			const gap = await page.evaluate(() => {
				const list = document.querySelector('.tab-bar-items')!;
				const before = getComputedStyle(list, '::before');
				const x = new DOMMatrix(before.transform).m41 + parseFloat(before.width) / 2 + list.getBoundingClientRect().left;
				const icon = list.querySelector('[aria-current="page"] .tab-bar-icon')!.getBoundingClientRect();
				return Math.abs(x - (icon.left + icon.width / 2));
			});
			expect(gap).toBeLessThan(2);
		});
	});
}

test.describe('landing header on small phones', () => {
	for (const width of [320, 360]) {
		test(`logo keeps its size and the hero pill stays on one line at ${width}px`, async ({ page }) => {
			await page.setViewportSize({ width, height: 760 });
			await page.goto('/');
			const mark = await page.locator('.land-header .land-brand .brand-mark').boundingBox();
			expect(mark!.width).toBeGreaterThanOrEqual(25);
			const pill = await page.locator('.land-pill').boundingBox();
			expect(pill!.height).toBeLessThan(40);
			expect((await sideways(page)).over).toBeLessThanOrEqual(1);
		});
	}
});

test.describe('home on tablets and desktops', () => {
	for (const width of [768, 1024, 1440, 1920]) {
		test(`home fits ${width}px`, async ({ page }) => {
			await page.setViewportSize({ width, height: 900 });
			await page.goto('/home');
			await page.waitForLoadState('networkidle');
			expect((await sideways(page)).over).toBeLessThanOrEqual(1);
			await expect(page.getByRole('textbox', { name: 'Ask the agent' })).toBeVisible();
		});
	}
});
