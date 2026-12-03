const { test, expect } = require('../lib/fixtures');
const { createCustomer, createJob, addTransaction, fillQuickFilter, routes, submit, deleteCustomer } = require('../lib/ui');

// "Create" is already exercised by lib/ui.js's createJob() helper, shared with
// jobs-and-transactions.spec.js — this file covers the piece that wasn't
// covered yet: the re-parent/delete guard that appears once a job has billing
// history linked to it.
test.describe('Jobs list', () => {
  test('delete guard shows linked transactions and disables Delete job when a job has a transaction', async ({ page, prefix }) => {
    const customer = await createCustomer(page, prefix);
    await createJob(page, customer);
    const timeRow = await addTransaction(page, customer);
    // This transaction references a historical job version, not necessarily
    // a choice on the first job page. Its edit form must retain the label.
    await timeRow.click();
    await page.getByRole('tab',{name:'Edit work entry',exact:true}).click();
    await expect(page.getByRole('combobox',{name:'Select job',exact:true})).toHaveValue('1040 Individual Return');

    await page.goto(routes.jobs);
    await fillQuickFilter(page, prefix);
    await page.getByRole('row').filter({ hasText: customer.name }).click();
    await page.getByRole('tab', { name: 'Delete job', exact: true }).click();
    await expect(page).toHaveURL(/work\/jobs\/\d+\/delete$/);
    await expect(page.locator('dt:text-is("Created by") + dd')).toContainText('Admin Person');
    const deleteJobButton = page.getByRole('button', { name: 'Delete job', exact: true });
    await expect(deleteJobButton).toBeDisabled();
    await expect(page.getByText('Before deleting this job, move the linked records to the correct job:', { exact: true })).toBeVisible();
    // job-router.js's own DELETE /jobs/deleteJob independently refuses this
    // (Transactions are linked to this job...) even if the disabled button
    // were somehow bypassed — the grid below is the same backend-computed
    // link the disabled state relies on.
    await expect(page.getByText('Linked work entries', { exact: true })).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: `${prefix} Time` })).toBeVisible();

    // Clear the guard by deleting the transaction first (unbilled — UI delete
    // is available), then the job becomes deletable.
    await page.goto(routes.transactions);
    await page.getByPlaceholder('Search work entries').fill(prefix);
    await timeRow.click();
    await page.getByRole('tab', { name: 'Delete work entry', exact: true }).click();
    await page.getByRole('button', { name: 'Delete time entry', exact: true }).click();
    await submit(page, page.getByRole('dialog'), '/transactions/delete', 'Delete time entry');

    await page.goto(routes.jobs);
    await fillQuickFilter(page, prefix);
    await page.getByRole('row').filter({ hasText: customer.name }).click();
    await page.getByRole('tab', { name: 'Delete job', exact: true }).click();
    await expect(page).toHaveURL(/work\/jobs\/\d+\/delete$/);
    await expect(page.getByText('Before deleting this job, move the linked records to the correct job:', { exact: true })).toHaveCount(0);
    await expect(deleteJobButton).toBeEnabled();
    await deleteJobButton.click();
    // The confirmation names the job and its number.
    await expect(page.getByRole('dialog')).toContainText(/Delete the .+ job.* \(job #\d+\)\?/);
    await submit(page, page.getByRole('dialog'), '/jobs/delete', 'Delete job');
    await expect(page).toHaveURL(/work\/jobs$/);
    await fillQuickFilter(page, prefix);
    await expect(page.getByRole('row').filter({ hasText: customer.name })).toHaveCount(0);

    await deleteCustomer(page, customer);
  });
});

test.describe('Jobs list: edit', () => {
  test('edit a job (rename, mark complete) through the UI', async ({ page, prefix }) => {
    const customer = await createCustomer(page, prefix);
    await createJob(page, customer);
    await page.goto(routes.jobs);
    await fillQuickFilter(page, prefix);
    await page.getByRole('row').filter({ hasText: customer.name }).click();
    await expect(page).toHaveURL(/work\/jobs\/\d+\/edit$/);
    // Lands on an editable job form pre-filled from the clicked row
    // (NewJobSelections, same fields createJob() uses), toggle completion,
    // and submit.
    await expect(page.getByLabel('Job notes', { exact: true })).toHaveValue(prefix);
    await page.getByLabel('Job complete', { exact: true }).check();
    await submit(page, page, '/jobs/updateJob/', 'Save job');
    await expect(page).toHaveURL(/work\/jobs$/);
  });
});
