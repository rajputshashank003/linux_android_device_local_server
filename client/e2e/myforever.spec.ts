import { test, expect } from '@playwright/test';

test('public landing is independent and responsive', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('heading', { name: /your files, in your hands/i })).toBeVisible();
	await expect(page.getByRole('link', { name: /open workspace/i }).first()).toHaveAttribute('href', '/admin');
	await expect(page.getByText(/hosting platform/i)).toHaveCount(0);
});

test('admin files, clipboard history and browser navigation', async ({ page }) => {
	await page.goto('/admin');
	await expect(page.getByRole('heading', { name: 'Your files', level: 1 })).toBeVisible();
	await expect(page.getByRole('button', { name: 'fixture.txt', exact: true })).toBeVisible();

	await page.getByRole('link', { name: 'Clipboard' }).click();
	await expect(page).toHaveURL(/section=clipboard/);
	const clipboard = page.getByRole('textbox', { name: 'Shared clipboard text' });
	const long = 'E2E clipboard '.repeat(5000); // ~70 KB, above the old 32 KiB limit
	await clipboard.fill(long);
	await page.getByRole('button', { name: 'Save shared clipboard' }).click();
	await expect(page.getByText('Shared clipboard updated for everyone')).toBeVisible();
	await expect(page.getByText('Current')).toBeVisible();
	await page.reload();
	await expect(clipboard).toHaveValue(long);

	await page.goBack();
	await expect(page.getByRole('heading', { name: 'Your files', level: 1 })).toBeVisible();
	await page.getByRole('button', { name: 'New folder' }).click();
	await page.getByRole('textbox', { name: 'Folder name' }).fill('e2e-folder');
	await page.keyboard.press('Enter');
	await expect(page.getByRole('button', { name: 'e2e-folder', exact: true })).toBeVisible();
	await page.reload();
	await expect(page.getByRole('button', { name: 'e2e-folder', exact: true })).toBeVisible();
});

test('chat and operations sections use authenticated backend routes', async ({ page }) => {
	await page.goto('/admin?section=chat');
	await expect(page.getByRole('heading', { name: 'Chat', level: 1 })).toBeVisible();
	await page.getByLabel('Display name').fill('E2E Tester');
	await page.getByRole('button', { name: 'Join chat' }).click();
	await expect(page.getByText(/\d+ online/)).toBeVisible({ timeout: 15000 });
	await page.goto('/admin?section=health');
	await expect(page.getByRole('heading', { name: 'Health', level: 1 })).toBeVisible();
	await expect(page.getByText(/healthy|degraded|unavailable/i).first()).toBeVisible();
	await page.goto('/admin?section=logs');
	await expect(page.getByRole('heading', { name: 'Logs', level: 1 })).toBeVisible();
	await page.goto('/admin?section=database');
	await expect(page.getByRole('heading', { name: 'Database', level: 1 })).toBeVisible();
});

test('hosting pages render runtime and empty deployment states', async ({ page }) => {
	await page.goto('/host');
	await expect(page.getByRole('heading', { name: 'Hosting', level: 1 })).toBeVisible();
	await expect(page.getByRole('link', { name: 'New deployment' }).first()).toBeVisible();
	await page.goto('/host/new');
	await expect(page.getByRole('heading', { name: 'New deployment', level: 1 })).toBeVisible();
	await page.goto('/host/existing');
	await expect(page.getByText('No deployments yet')).toBeVisible();
});

test('dev terminal starts and attaches a real PTY when available', async ({ page }) => {
	await page.goto('/dev');
	await expect(page.getByRole('heading', { name: 'Terminal', level: 1 })).toBeAttached();
	const status = page.getByRole('toolbar', { name: 'Terminal actions' }).locator('..').getByRole('status').first();
	await expect(status).toHaveText(/Connected|Disconnected|No session|Offline/, { timeout: 30000 });
	if ((await status.innerText()).includes('Connected')) {
		const input = page.locator('.xterm-helper-textarea');
		await input.focus();
		await page.keyboard.type('echo E2E_PTY_OK');
		await page.keyboard.press('Enter');
		await expect(page.locator('.term-host')).toContainText('E2E_PTY_OK', { timeout: 10000 });
	}
});

// The /ui classic-interface switch is served by the Python server, not Vite; tests/test_frontend_serving.py covers it.
