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
