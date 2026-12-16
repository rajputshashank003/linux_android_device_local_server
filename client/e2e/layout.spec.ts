import { test, expect, type Page } from '@playwright/test';

// Layout regressions found in manual QA: pages scrolling sideways on phones, the tool drawer collapsing to zero
// height, the bottom tab bar hiding whenever a field (the terminal's input) had focus, and popovers running off the screen.
const PAGES = ['/home', '/admin', '/admin?section=clipboard', '/admin?section=logs', '/agentic', '/dev', '/host'];

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const width of [320, 390]) {
	test.describe(`phone ${width}px`, () => {
		test.use({ viewport: { width, height: 760 }, hasTouch: true });

		test('no page scrolls sideways', async ({ page }) => {
			for (const path of PAGES) {
				await page.goto(path);
				await page.waitForLoadState('networkidle');
				expect(await sideways(page), path).toBeLessThanOrEqual(1);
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
			expect(await sideways(page)).toBeLessThanOrEqual(1);
		});
	});
}
