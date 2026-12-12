const { test, expect } = require('../lib/fixtures');
const { createCustomer, createJob, closeForm, expectGridValue, routes, submit } = require('../lib/ui');
const { prepare, types } = require('../lib/mistakes');
const { rows } = require('../lib/db');
const { rememberObject } = require('../lib/storage');

async function addCharge(page, client, entityId, date, amount) {
  const form = await prepare(page, client, 'charge', String(amount));
  await expect(form.getByRole('combobox', { name: /Billing business/ })).toHaveValue(entityId);
  await form.getByLabel('Quantity', { exact: true }).fill('1');
  const dateField = form.getByRole('textbox', { name: 'Select date', exact: true });
  await dateField.fill(date);
  await dateField.press('Tab');
  await expect(dateField).toHaveValue(date);
  await submit(page, form, types.charge.endpoint);
  await closeForm(page);
}

function issuedInvoices(client) {
  return rows(`SELECT customer_invoice_id, invoice_number, total_amount_due FROM customer_invoices
    WHERE account_id=9001 AND customer_id=${client.id} AND parent_invoice_id IS NULL`);
}

async function openBillingRun(page, entityId, through, search, expectedRows) {
  await expect(async () => {
    await page.goto(routes.createInvoice);
    const business = page.getByRole('combobox', { name: /Billing business/ });
    await business.selectOption(entityId);
    await expect(business).toHaveValue(entityId);
    await page.getByLabel('Work through', { exact: true }).fill(through);
    await page.getByPlaceholder('Search by name or business').fill(search);
    for (const [row, total] of expectedRows) {
      await expect(row).toBeVisible({ timeout: 5000 });
      await expectGridValue(page, row, 'invoice_total', total);
    }
  }).toPass({ timeout: 60000 });
}

async function finalizeSelection(page, prefix, total) {
  const summary = `1 selected, Invoice total ${total}`;
  await expect(page.getByText(summary, { exact: true })).toBeVisible();
  await expect(page.getByLabel('Create CSV only')).toBeChecked();
  await page.getByLabel('Create CSV only').uncheck();
  await page.getByLabel('Lock and finalize selected invoices').check();
  const dialog = page.getByRole('dialog', { name: 'Confirm finalization' });
  // The selected client's deferred checks must finish before confirmation opens.
  await expect(async () => {
    await page.getByRole('button', { name: 'Finalize invoices', exact: true }).click();
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 30000 });
  await expect(dialog.getByText(summary, { exact: true })).toBeVisible();
  const download = page.waitForEvent('download');
  const body = await submit(page, dialog, '/invoices/createInvoice/', 'Finalize 1 invoice');
  if (body.fileLocation) rememberObject(prefix, body.fileLocation);
  expect(await (await download).failure()).toBeNull();
}

test('December work held out of January billing carries into the February invoice', async ({ page, prefix }) => {
  test.setTimeout(180000);
  const [defaultBusiness] = rows('SELECT billing_entity_id FROM billing_entities WHERE account_id=9001 AND is_default');
  const entityId = String(defaultBusiness.billing_entity_id);
  const held = await createCustomer(page, `${prefix}_Held`);
  const other = await createCustomer(page, `${prefix}_Other`);
  await createJob(page, held);
  await createJob(page, other);
  await addCharge(page, held, entityId, '12/15/2025', 100);
  await addCharge(page, other, entityId, '12/16/2025', 50);

  const grid = page.getByRole('grid');
  const heldRow = grid.locator(`[role="row"][data-id="${held.id}"]`);
  const otherRow = grid.locator(`[role="row"][data-id="${other.id}"]`);
  const heldCheckbox = heldRow.locator('.MuiDataGrid-cellCheckbox input');
  const otherCheckbox = otherRow.locator('.MuiDataGrid-cellCheckbox input');
  await openBillingRun(page, entityId, '2025-12-31', prefix, [[heldRow, '$100.00'], [otherRow, '$50.00']]);
  await page.getByRole('checkbox', { name: 'Select all eligible clients', exact: true }).click();
  await expect(page.getByText('2 selected, Invoice total $150.00', { exact: true })).toBeVisible();
  await expect(heldCheckbox).toBeChecked();
  await expect(otherCheckbox).toBeChecked();
  // The held count also includes any other clients in this business outside the search.
  const heldCount = page.getByText(/^\d+ held \(carry forward to the next bill\)$/);
  const alreadyHeld = Number.parseInt(await heldCount.innerText(), 10);
  await heldCheckbox.click({ force: true });
  await expect(heldCheckbox).not.toBeChecked();
  await expect(otherCheckbox).toBeChecked();
  await expect(heldCount).toHaveText(`${alreadyHeld + 1} held (carry forward to the next bill)`);
  await finalizeSelection(page, prefix, '$50.00');
  expect(issuedInvoices(other).map(invoice => Number(invoice.total_amount_due))).toEqual([50]);
  expect(issuedInvoices(held)).toHaveLength(0);

  await addCharge(page, held, entityId, '01/15/2026', 200);
  await openBillingRun(page, entityId, '2026-01-31', held.prefix, [[heldRow, '$300.00']]);
  await expect(heldCheckbox).not.toBeChecked();
  await heldCheckbox.click({ force: true });
  await expect(heldCheckbox).toBeChecked();
  await finalizeSelection(page, prefix, '$300.00');
  const issued = issuedInvoices(held);
  expect(issued.map(invoice => Number(invoice.total_amount_due))).toEqual([300]);
  await page.goto(routes.invoices);
  await page.getByPlaceholder('Search invoices').fill(issued[0].invoice_number);
  await page.locator(`[role="row"][data-id="${issued[0].customer_invoice_id}"]`).click();
  const summary = page.getByRole('region', { name: 'Invoice summary' });
  await expect(summary.getByRole('group', { name: 'Total amount due', exact: true })).toContainText('$300.00');
});
