import { test, expect } from '@playwright/test';

test('public landing is independent and responsive', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('heading', { name: /your files, in your hands/i })).toBeVisible();
	await expect(page.getByRole('link', { name: /open workspace/i }).first()).toHaveAttribute('href', '/home');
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
	// Without a Termux shell (CI) the page replaces the panes with a "Shell unavailable" notice.
	const unavailable = page.getByText('Shell unavailable');
	await expect(status.or(unavailable)).toBeVisible({ timeout: 30000 });
	if (await unavailable.isVisible()) return;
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

test('tool sidebar opens a tool beside another page, resizes, and survives a reload', async ({ page, isMobile }) => {
	await page.goto('/agentic');
	if (isMobile) {
		// Narrow screens: the rail is a header drawer and the panel a full-screen sheet without a divider.
		await page.getByRole('button', { name: 'Open a tool beside this page' }).click();
		await page.getByRole('navigation', { name: 'Open beside' }).getByRole('button', { name: 'Open Tools beside this page' }).click();
		const sheet = page.getByRole('region', { name: 'Tools panel' });
		await sheet.getByRole('link', { name: 'Files', exact: true }).click();
		await expect(sheet.getByRole('heading', { name: 'Your files', level: 1 })).toBeVisible();
		await expect(page.getByRole('separator', { name: 'Resize tool panel' })).toHaveCount(0);
		await sheet.getByRole('button', { name: 'Close Tools panel' }).click();
		await expect(sheet).toHaveCount(0);
		return;
	}
	// Collapsed, only the icon column is hit-testable; hovering peeks the labels as an overlay.
	const rail = page.getByRole('navigation', { name: 'Open beside' });
	await rail.hover();
	await expect(rail).toHaveAttribute('data-expanded');
	await rail.getByRole('button', { name: 'Open Tools beside this page' }).click();
	const panel = page.getByRole('region', { name: 'Tools panel' });
	await panel.getByRole('link', { name: 'Files', exact: true }).click();
	await expect(panel.getByRole('button', { name: 'fixture.txt', exact: true })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Your files', level: 1 })).toHaveCount(1); // only inside the panel
	expect(await page.title()).toMatch(/Agentic Chat/);

	const divider = page.getByRole('separator', { name: 'Resize tool panel' });
	const before = Number(await divider.getAttribute('aria-valuenow'));
	const box = (await divider.boundingBox())!;
	const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x - 60, y, { steps: 4 });
	await page.mouse.move(x - 120, y, { steps: 4 });
	await page.mouse.up();
	await expect.poll(async () => Number(await divider.getAttribute('aria-valuenow'))).toBeGreaterThanOrEqual(before + 118);
	const after = Number(await divider.getAttribute('aria-valuenow'));
	expect(after).toBeLessThanOrEqual(before + 122);
	const panelWidth = (await page.locator('#tool-panel').boundingBox())!.width;

	await page.reload();
	await expect(panel.getByRole('button', { name: 'fixture.txt', exact: true })).toBeVisible();
	await expect(divider).toHaveAttribute('aria-valuenow', String(after));
	expect(Math.abs((await page.locator('#tool-panel').boundingBox())!.width - panelWidth)).toBeLessThanOrEqual(1);

	await panel.getByRole('button', { name: 'Close Tools panel' }).click();
	await expect(panel).toHaveCount(0);
});
