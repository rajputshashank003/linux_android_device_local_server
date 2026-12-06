import { expect, test } from '@playwright/test';

test('public preview keeps public copy separate from the admin shell', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /your files, in your hands/i })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Admin Login' })).toHaveAttribute('href', '/admin');
  await expect(page.getByText(/hosting/i)).toHaveCount(0);
});

test('Admin Login reaches the local admin UI preview without backend access', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Admin Login' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading', { name: 'Admin portal migration preview' })).toBeVisible();
  await expect(page.getByText(/no backend connection/i)).toBeVisible();
});

test('direct and refreshed admin routes keep the admin entry', async ({ page }) => {
  await page.goto('/admin/login');
  await expect(page.getByRole('heading', { name: 'Admin portal migration preview' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Admin portal migration preview' })).toBeVisible();
});
