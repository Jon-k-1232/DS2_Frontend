const { test, expect } = require('../lib/fixtures');
const { authenticate } = require('../lib/auth');

// Reports require super admin access. Use account 1's read-only fixture for exports.
test.use({ identity: 'readonly' });

test.describe('Analytics exports (account 1, read-only)', () => {
  test('admin identity cannot reach any Analytics page', async ({ browser }) => {
    // Documented once here rather than in every read-only test above: confirm
    // the gate itself with the write-capable identity, matching the pattern
    // already established for Account Users / Account Audit.
    const context = await browser.newContext();
    try {
      await authenticate(context, 'admin');
      const page = await context.newPage();
      await page.goto('http://localhost:3003/reports/client-rates');
      await expect(page.getByRole('alert').filter({ hasText: 'Only super admins can open this page.' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Back to home', exact: true })).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('Client Work Report runs for a selected client and downloads CSV and PDF', async ({ page }) => {
    await page.goto('/reports/client-work');
    await page.getByRole('combobox', { name: 'Clients' }).click();
    await page.getByRole('listbox').getByRole('option').first().click();
    await page.getByRole('button', { name: 'Run', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Definitions' })).toBeVisible();
    for (const format of ['CSV', 'PDF']) {
      const pending = page.waitForEvent('download');
      await page.getByRole('button', { name: format, exact: true }).click();
      const download = await pending;
      expect(download.suggestedFilename()).toBe(`client_work.${format.toLowerCase()}`);
      expect(await download.failure()).toBeNull();
    }
  });

  test('Client Rates CSV button downloads a file', async ({ page }) => {
    await page.goto('/reports/client-rates');
    await expect(page.getByRole('heading', { name: 'Client rates', exact: true })).toBeVisible();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'CSV', exact: true }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.csv$/i);
    expect(await download.failure()).toBeNull();
  });

  test('Time Allocation CSV button downloads a file', async ({ page }) => {
    await page.goto('/reports/time-allocation');
    await expect(page.getByRole('heading', { name: 'Time allocation', exact: true })).toBeVisible();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'CSV', exact: true }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.csv$/i);
    expect(await download.failure()).toBeNull();
  });
});
