import { expect, test } from '@playwright/test';

test('public landing keeps public copy separate from the authenticated workspace', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('heading', { name: /your files, in your hands/i })).toBeVisible();
	await expect(page.getByRole('link', { name: /open workspace/i }).first()).toHaveAttribute('href', '/admin');
	await expect(page.getByText(/hosting/i)).toHaveCount(0);
});

test('Open workspace opens the workspace', async ({ page }) => {
	await page.goto('/');
	await page
		.getByRole('link', { name: /open workspace/i })
		.first()
		.click();
	await expect(page).toHaveURL(/\/admin$/);
	await expect(page.getByRole('heading', { name: 'Your files', level: 1 })).toBeVisible();
});

test('direct and refreshed admin routes keep the admin entry', async ({ page }) => {
	await page.goto('/admin/login');
	await expect(page.getByRole('heading', { name: 'Your files', level: 1 })).toBeVisible();
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Your files', level: 1 })).toBeVisible();
});
