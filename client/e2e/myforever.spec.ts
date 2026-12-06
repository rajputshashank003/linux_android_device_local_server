import { test, expect } from '@playwright/test';
test('public landing is independent and responsive', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('heading', { name: /Your files,/ })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Admin Login' })).toBeVisible();
	await expect(page.getByText(/hosting platform/i)).toHaveCount(0);
});
test('admin file workflows, clipboard, and browser navigation', async ({ page }) => {
	await page.goto('/admin');
	await expect(page.getByRole('heading', { name: 'Your files' })).toBeVisible();
	await expect(page.getByText('fixture.txt')).toBeVisible();
	await page.getByRole('link', { name: 'Clipboard' }).click();
	await expect(page.getByRole('heading', { name: 'Shared Clipboard' })).toBeVisible();
	await page.getByRole('textbox', { name: 'Shared clipboard text' }).fill('E2E clipboard');
	await page.getByRole('button', { name: 'Save shared clipboard' }).click();
	await expect(page.locator('.status-message')).toHaveText('Done.');
	await page.getByRole('link', { name: 'Files' }).click();
	page.once('dialog', (dialog) => dialog.accept('e2e-folder'));
	await page.getByRole('button', { name: 'New folder' }).click();
	await expect(page.getByText('e2e-folder')).toBeVisible();
	await page.reload();
	await expect(page.getByText('e2e-folder')).toBeVisible();
});
test('chat and operations screens use authenticated backend routes', async ({ page }) => {
	await page.goto('/admin?section=chat');
	await expect(page.getByRole('heading', { name: 'Community Chat' })).toBeVisible();
	await expect(page.getByText(/Connected|Connecting/)).toBeVisible({ timeout: 15000 });
	await page.goto('/admin?section=health');
	await expect(page.getByRole('heading', { name: 'Health' })).toBeVisible();
	await expect(page.getByText(/overall|healthy|degraded/i).first()).toBeVisible();
	await page.goto('/admin?section=logs');
	await expect(page.getByRole('heading', { name: 'Server Logs' })).toBeVisible();
	await page.goto('/admin?section=database');
	await expect(page.getByRole('heading', { name: 'Data Explorer' }).first()).toBeVisible();
	await expect(page.getByText('SQLite')).toBeVisible();
});
test('hosting pages render real runtime and empty deployment states', async ({ page }) => {
	await page.goto('/host');
	await expect(page.getByRole('heading', { name: 'My Hosting' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Host New' })).toBeVisible();
	await page.goto('/host/new');
	await expect(page.getByRole('heading', { name: 'Host New' })).toBeVisible();
	await page.goto('/host/existing');
	await expect(page.getByText('No deployments yet')).toBeVisible();
});
test('Dev terminal route starts and attaches a real Termux PTY when available', async ({ page }) => {
	await page.goto('/dev');
	await expect(page.getByRole('heading', { name: 'Developer Terminal' })).toBeVisible();
	const status = page.locator('.terminal-status');
	await expect(status).toContainText(/CONNECTED|ERROR/, { timeout: 30000 });
	if (await status.innerText().then((x) => x.includes('CONNECTED'))) {
		const input = page.locator('.xterm-helper-textarea');
		await input.fill('pwd');
		await input.press('Enter');
		await expect(page.locator('.terminal-host')).toContainText(/\/data\/data|\/home/, { timeout: 10000 });
	}
});
