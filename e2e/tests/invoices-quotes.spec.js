const { test, expect } = require('../lib/fixtures');
const { billedCustomer, finalize, openForm, closeForm, choose, submit, routes } = require('../lib/ui');
const { rows } = require('../lib/db');

test.describe('Invoice detail', () => {
  test('an issued statement stays frozen while later receipts change its separately displayed current balance', async ({ page, prefix }) => {
    const customer = await billedCustomer(page, prefix);
    await finalize(page, customer);
    const [invoice] = rows(`SELECT customer_invoice_id,invoice_number FROM customer_invoices WHERE account_id=9001 AND customer_id=${customer.id} AND parent_invoice_id IS NULL`);

    let d = await openForm(page, routes.payments, 'Add payment');
    await choose(page, d, 'Select client', customer.name);
    await d.getByRole('combobox', { name: 'Select invoice for invoice payment', exact: true }).fill(invoice.invoice_number);
    await page.getByRole('option').filter({ hasText: invoice.invoice_number }).click();
    await choose(page, d, 'Select team member', 'Admin Person');
    await choose(page, d, 'Form of payment', 'Check');
    await d.getByLabel('Payment reference number').fill(prefix);
    await d.getByLabel('Payment amount', { exact: true }).fill('5');
    await submit(page, d, '/payments/createPayment/');
    await closeForm(page);

    d = await openForm(page, routes.writeoffs, 'Add write-off');
    await choose(page, d, 'Select client', customer.name);
    await d.getByRole('combobox', { name: 'Select prior invoice' }).fill(invoice.invoice_number);
    await page.getByRole('option').filter({ hasText: invoice.invoice_number }).click();
    await d.getByLabel('Reason for write-off').fill(`${prefix} courtesy`);
    await d.getByLabel('Write-off amount').fill('2');
    await submit(page, d, '/writeOffs/createWriteOffs/');
    await closeForm(page);

    await page.goto(routes.invoices);
    await page.getByPlaceholder('Search invoices').fill(invoice.invoice_number);
    await page.locator(`[role="row"][data-id="${invoice.customer_invoice_id}"]`).click();
    await expect(page).toHaveURL(/billing\/invoices\/\d+\/work$/);
    // The invoice summary card heads the page: number, balance tiles and details.
    const summary = page.getByRole('region', { name: 'Invoice summary' });
    await expect(summary.getByRole('heading', { name: `Invoice ${invoice.invoice_number}`, exact: true })).toBeVisible();
    // These receipts arrived after finalize. They change current debt but
    // cannot rewrite the original issued totals or its frozen membership.
    const tile = name => summary.getByRole('group', { name, exact: true });
    await expect(tile('Total amount due')).toContainText('$22.50');
    await expect(summary.locator('dt:text-is("Payments and held credit") + dd')).toHaveText('$0.00');
    await expect(tile('Write-offs')).toContainText('$0.00');
    await expect(tile('Current balance')).toContainText('$15.50');

    await page.getByRole('tab', { name: 'Payments', exact: true }).click();
    await expect(page).toHaveURL(/billing\/invoices\/\d+\/payments$/);
    await expect(page.getByRole('grid').locator('[role="row"][data-id]')).toHaveCount(0);

    await page.getByRole('tab', { name: 'Write-offs', exact: true }).click();
    await expect(page).toHaveURL(/billing\/invoices\/\d+\/write-offs$/);
    await expect(page.getByRole('grid').locator('[role="row"][data-id]')).toHaveCount(0);
    expect(rows(`SELECT payment_amount FROM customer_payments WHERE account_id=9001 AND customer_id=${customer.id}`).map(r=>Number(r.payment_amount))).toEqual([-5]);
    expect(rows(`SELECT writeoff_amount FROM customer_writeoffs WHERE account_id=9001 AND customer_id=${customer.id}`).map(r=>Number(r.writeoff_amount))).toEqual([-2]);
  });
});

// /billing/quotes has no sidebar link (SidebarRoutes.js comments out the
// Quotes entry) and no create/delete UI at all: QuotesGrid.js passes no
// arrayOfButtons, no enableSingleRowClick and no routeToPass — a pure
// read-only display. The backend's POST /quotes/createQuote, PUT
// /quotes/updateQuote and DELETE /quotes/deleteQuote (quotes-router.js) are
// never called from anywhere in the frontend (grepped PostCalls.js/PutCalls.
// js/DeleteCalls.js — no reference at all), and the one place that once
// linked to a create-quote view is commented out in InvoiceRoutes.js pointing
// at the wrong component (`<WriteOff .../>` for a route named createQuote)
// even in its dead state. Per the task's own instructions this is a
// genuinely unsupported UI path (not fabricated here) — create/delete stay
// uncovered; only the "renders, doesn't hang" defect below was fixed.
//
// FIXED: QuotesGrid.js gated its render on `customerData.quotesList` being
// truthy, but getInitialAppData (FetchCalls.js) never fetched or set a
// quotesList key at all — confirmed by grep (no "quotesList" anywhere near
// getInitialAppData) and by DOM (the page body never advanced past
// "Loading..."). Fixed with a dedicated fetch on this page (QuotesGrid.js
// now calls the existing GET /quotes/getActiveQuotes/:accountID/:userID via
// a new FetchCalls.fetchQuotesList and merges the result into customerData)
// rather than touching the shared initial-app-data blob — account 9001 has
// zero quotes today, so this also exercises the grid's empty state (MUI's
// built-in "No rows" overlay inside a still-present grid, not a permanent
// Loading screen).
test.describe('Quotes', () => {
  test('the quotes list renders its real content, not permanent Loading', async ({ page }) => {
    await page.goto('/billing/quotes');
    await expect(page.getByRole('grid')).toBeVisible();
    await expect(page.getByText('Loading...', { exact: true })).toHaveCount(0);
    // QuotesGrid now waits behind a SectionSkeleton status named "Loading quotes".
    await expect(page.getByRole('status', { name: 'Loading quotes', exact: true })).toHaveCount(0);
  });
});

test.describe('Accounts Receivable (account 9001)', () => {
  test('age-filter chips narrow the AR table for a real 9001 balance', async ({ page, prefix }) => {
    const customer = await billedCustomer(page, prefix);
    await finalize(page, customer);

    await page.goto('/receivables/aging');
    await expect(page.getByRole('heading', { name: 'Accounts receivable', exact: true })).toBeVisible();
    // A brand-new invoice is 0 days old — must show under "All ages" and
    // under "0–30 days", and disappear from the older buckets.
    for (const label of ['All ages', '0–30 days']) {
      await page.getByRole('button', { name: label, exact: true }).first().click();
      await expect(page.getByRole('row').filter({ hasText: customer.name })).toBeVisible();
    }
    for (const label of ['31–60 days', '61–90 days', '> 90 days']) {
      await page.getByRole('button', { name: label, exact: true }).first().click();
      await expect(page.getByRole('row').filter({ hasText: customer.name })).toHaveCount(0);
    }
  });
});

test.describe('Account Audit (super-admin gate)', () => {
  // The ordinary admin fixture stays refused. H6's scoped Super Admin
  // navigation fixture exercises the authorized destination separately.
  test('admin identity is refused the Account Audit page', async ({ page }) => {
    await page.goto('/reports/account-audit');
    await expect(page.getByRole('alert').filter({ hasText: 'Only super admins can open this page.' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Back to home', exact: true })).toBeVisible();
  });
});
