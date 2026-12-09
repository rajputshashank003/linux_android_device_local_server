import { test, expect } from '@playwright/test';

test('public landing is independent and responsive', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('heading', { name: /your files, in your hands/i })).toBeVisible();
	await expect(page.getByRole('link', { name: /open workspace/i }).first()).toHaveAttribute('href', '/admin');
	await expect(page.getByText(/hosting platform/i)).toHaveCount(0);
});

test('admin files, clipboard history and browser navigation', async ({ page }, testInfo) => {
	await page.goto('/admin');
	await expect(page.getByRole('heading', { name: 'Your files', level: 1 })).toBeVisible();
	await expect(page.getByRole('button', { name: 'fixture.txt', exact: true })).toBeVisible();

	await page.getByRole('link', { name: 'Clipboard' }).click();
	await expect(page).toHaveURL(/section=clipboard/);
	const clipboard = page.getByRole('textbox', { name: 'Shared clipboard text' });
	// Both projects share one fixture database, so text and names are unique per project.
	const project = testInfo.project.name;
	const long = `E2E clipboard ${project} `.repeat(4000); // ~90 KB, above the old 32 KiB limit
	const marker = `E2E clipboard ${project} E2E`; // never a substring of the other project's text
	await clipboard.fill(long);
	await page.getByRole('button', { name: 'Save shared clipboard' }).click();
	await expect(page.getByText('Shared clipboard updated for everyone')).toBeVisible();
	await expect(page.getByText('Current', { exact: true })).toBeVisible();
	await page.reload();
	// The other project may have saved since; either way the editor shows the newest shared text.
	await expect(clipboard).toHaveValue(/^E2E clipboard /);

	// Library: pin this project's entry, file it in a new folder, and search.
	const library = page.getByRole('region', { name: 'Library' });
	const entry = library.getByRole('listitem').filter({ hasText: marker });
	await expect(entry).toHaveCount(1);
	const pin = entry.getByRole('button', { name: /^Pin / });
	const pinned = await pin.getAttribute('aria-pressed');
	await pin.click();
	await expect(pin).toHaveAttribute('aria-pressed', pinned === 'true' ? 'false' : 'true');
	const folder = `e2e-${project}-clips`;
	await entry.getByRole('button', { name: /^More actions for / }).click();
	await page.getByRole('menuitem', { name: 'Move to…' }).click();
	await page.getByRole('menuitem', { name: 'New folder…' }).click();
	await page.getByRole('textbox', { name: 'Folder name' }).fill(folder);
	await page.keyboard.press('Enter');
	const folderButton = library.getByRole('button', { name: new RegExp(`^${folder}\\b(?!-)`) });
	await expect(folderButton).toBeVisible();
	await folderButton.click();
	await expect(library.getByRole('listitem').filter({ hasText: marker })).toHaveCount(1);
	const search = library.getByRole('searchbox', { name: 'Search clipboard history' });
	await search.fill('no-such-text');
	await expect(library.getByText('No results for “no-such-text”')).toBeVisible();
	await search.press('Escape');
	await expect(search).toHaveValue('');

	await page.goBack();
	await expect(page.getByRole('heading', { name: 'Your files', level: 1 })).toBeVisible();
	await page.getByRole('button', { name: 'New folder' }).click();
	const shareFolder = `e2e-folder-${project}`;
	await page.getByRole('textbox', { name: 'Folder name' }).fill(shareFolder);
	await page.keyboard.press('Enter');
	await expect(page.getByRole('button', { name: shareFolder, exact: true })).toBeVisible();
	await page.reload();
	await expect(page.getByRole('button', { name: shareFolder, exact: true })).toBeVisible();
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
	// Scope to the first pane: with split view open there are two panes, each with its own toolbar and xterm.
	const pane = page.getByRole('region', { name: /^Terminal( 1)?$/ });
	const status = pane.getByRole('toolbar', { name: 'Terminal actions' }).locator('..').getByRole('status').first();
	await expect(status).toHaveText(/Connected|Disconnected|No session|Offline|In use elsewhere/, { timeout: 30000 });
	if ((await status.innerText()).includes('Connected')) {
		const input = pane.locator('.xterm-helper-textarea');
		await input.focus();
		await page.keyboard.type('echo E2E_PTY_OK');
		await page.keyboard.press('Enter');
		await expect(pane.locator('.term-host')).toContainText('E2E_PTY_OK', { timeout: 10000 });
	}
});

// The /ui classic-interface switch is served by the Python server, not Vite; tests/test_frontend_serving.py covers it.
