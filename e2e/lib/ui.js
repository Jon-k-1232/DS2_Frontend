const { expect } = require('@playwright/test');
const { rows, literal } = require('./db');
const { rememberObject } = require('./storage');
const { saveDownload } = require('./download');
const routes = { customers: '/clients', jobs: '/work/jobs', transactions: '/work/entries', payments: '/payments/receipts/legacy', writeoffs: '/receivables/write-offs', retainers: '/payments/retainers', createInvoice: '/billing/create', invoices: '/billing/invoices' };
async function choose(page, scope, label, text) {
  const input = scope.getByRole('combobox', { name: label, exact: true });
  // A populated review/edit form may already have this value. Open the
  // choices explicitly so selecting it still exercises the actual control.
  await input.click();
  await input.fill(text);
  // .first(): this is a shared sandbox DB — a concurrent process can insert a
  // same-named fixture (observed live: a second "Eliza Smith", user_id 90047,
  // alongside the real fixture 90011) that makes an exact-text option match
  // resolve to more than one <li>. Every value this suite ever passes here is
  // either a fixed, known-unique catalog entry or a freshly E2E_-prefixed
  // name, so a real duplicate among THIS suite's own data would be a genuine
  // bug — but one from someone else's concurrently-inserted row is noise, not
  // a defect to chase, and the first (lowest option-order, i.e. lowest id)
  // match is always this suite's own canonical fixture.
  await page.getByRole('option', { name: text, exact: true }).first().click();
}
// Clicks the form's primary footer action. By default that is the one
// 'Save <noun>' button of an add/edit form (UI_CONVENTIONS.md); pass an exact
// name for any other primary ('Create CSV', 'Delete client', ...).
const primaryAction = (scope, button = /^Save /) => scope.getByRole('button', typeof button === 'string' ? { name: button, exact: true } : { name: button });
async function submit(page, scope, endpoint, button) {
  const response = page.waitForResponse(r => r.url().includes(endpoint) && ['POST','PUT','PATCH','DELETE'].includes(r.request().method()));
  await primaryAction(scope, button).click();
  const r = await response;
  const body = await r.json();
  expect(r.ok(), JSON.stringify(body)).toBeTruthy();
  expect(body.status, JSON.stringify(body)).toBe(200);
  return body;
}
async function openForm(page, route, button) {
  await page.goto(route);
  await page.getByRole('button', { name: button, exact: true }).click();
  return page.getByRole('dialog');
}
// Stable grid toolbars preserve the open form after a successful save.
// Close explicitly, while tolerating a form already closed by its own flow.
async function closeForm(page) {
  try { await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click({ timeout: 3000 }); } catch {}
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
// Wait for the register search or the MUI quick filter used by older catalogs.
// GridToolbarQuickFilter (CustomToolbar) puts aria-label="Search" on the
// TextField's wrapper <div>, which has no role, so that label is not used. The
// <input type="search"> is named by its placeholder, MUI's
// toolbarQuickFilterPlaceholder 'Search…' (with the single ellipsis character).
// It renders inside the DataGrid root (role=grid), so the match is scoped there.
async function fillQuickFilter(page, value) {
  const registerSearch = page.getByRole('group', { name: 'Filters', exact: true }).getByRole('textbox', { name: /^(Search |Find recurring plan$)/i });
  const gridQuickFilter = page.getByRole('grid').getByRole('searchbox', { name: 'Search…', exact: true });
  await registerSearch.or(gridQuickFilter).first().fill(value);
}
async function createCustomer(page, prefix) {
  const name = `${prefix} Mary Ann Van Buren`;
  const dialog = await openForm(page, routes.customers, 'Add client');
  await dialog.getByLabel('First name', { exact: true }).fill(`${prefix} Mary Ann`);
  await dialog.getByLabel('Last name', { exact: true }).fill('Van Buren');
  for (const [label, value] of Object.entries({ 'Street address':'123 Sandbox Lane', City:'Phoenix', State:'AZ', Zip:'85001', Phone:'6025550100', Email:`${prefix.toLowerCase()}@example.com` })) await dialog.getByLabel(label, {exact:true}).fill(value);
  await submit(page, dialog, '/customer/createCustomer/');
  await closeForm(page);
  await page.getByPlaceholder('Search clients').fill(prefix);
  await expect(page.getByRole('row').filter({ hasText: name })).toBeVisible();
  const [customer] = rows(`SELECT customer_id FROM customers WHERE account_id=9001 AND display_name=${literal(name)}`);
  expect(customer).toBeTruthy();
  return { name, id: customer.customer_id, prefix };
}
// entityId: file under this billing business instead of the form's own choice.
// Without one, wait for that choice: EntityPicker fetches /billing-entities on
// mount and only then auto-selects the default business, so saving earlier is
// refused with "Choose a billing business." (Bug D). The picker renders at once,
// even while loading, so count() tells whether this dialog has one at all.
const chooseBusiness = async (dialog, entityId) => {
  const picker = dialog.getByRole('combobox',{name:/Billing business/});
  if (entityId) await picker.selectOption(String(entityId));
  else if (await picker.count()) await expect(picker).not.toHaveValue('');
};
async function createJob(page, customer, {entityId} = {}) {
  const d = await openForm(page, routes.jobs, 'Add client job');
  await choose(page,d,'Select client',customer.name);
  await chooseBusiness(d,entityId);
  await choose(page,d,'Filter job types by category','Tax Compliance');
  await choose(page,d,'Type of job','1040 Individual Return');
  await d.getByLabel('Job notes').fill(customer.prefix);
  await submit(page,d,'/jobs/create');
  await closeForm(page);
}
async function addTransaction(page, customer, type='Time', {entityId} = {}) {
  const d = await openForm(page, routes.transactions, type === 'Time' ? 'Add time' : 'Add charge');
  await choose(page,d,'Select client',customer.name);
  await chooseBusiness(d,entityId);
  await choose(page,d,'Select job','1040 Individual Return');
  await choose(page,d,'Select team member','Eliza Smith');
  await choose(page,d,'General work description','Tax Return Preparation');
  await d.getByLabel('Work completed on job').fill(`${customer.prefix} ${type}`);
  // 0.3h is an exact 6-minute increment: TimeOptions/handleTimeCalculation
  // rounds logged time UP to the next 0.1h (6-minute) increment (see the
  // "Time (hours)" field's own helper text), so a value that isn't already on
  // a 6-minute boundary would silently bill a different quantity than typed
  // (e.g. 0.25h -> rounds up to 0.3h). Use 0.3h to keep quantity/total exact.
  if (type === 'Time') await d.getByLabel('Time (hours)').fill('0.3');
  else { await d.getByLabel('Quantity',{exact:true}).fill('2'); await d.getByLabel('Unit cost').fill('10'); }
  await expect(d.getByText(type === 'Time' ? /Total:\s*\$22\.50/ : /Total:\s*\$20\.00/)).toBeVisible();
  await submit(page,d,'/transactions/createTransaction/');
  await closeForm(page);
  await page.getByPlaceholder('Search work entries').fill(customer.prefix);
  const [transaction] = rows(`SELECT transaction_id FROM customer_transactions WHERE account_id=9001 AND customer_id=${customer.id} AND detailed_work_description=${literal(`${customer.prefix} ${type}`)} ORDER BY transaction_id DESC LIMIT 1`);
  expect(transaction).toBeTruthy();
  const row = page.locator(`[role="row"][data-id="${transaction.transaction_id}"]`);
  await expect(row).toBeVisible();
  await expectGridValue(page,row,'total_transaction',type === 'Time' ? '22.50' : '20.00');
  return row;
}
async function billedCustomer(page, prefix, {entityId} = {}) {
  const customer = await createCustomer(page,prefix);
  await createJob(page,customer,{entityId});
  await addTransaction(page,customer,'Time',{entityId});
  return customer;
}
// Root cause (found via diagnosis, not a flake): CreateInvoiceGrid.js now
// uses MUI X DataGrid's own default checkboxSelection column instead of a
// custom-rendered one. MUI's built-in row checkbox has a STATE-DEPENDENT
// accessible name — localeTextConstants.js: checkboxSelectionSelectRow
// ('Select row') while unchecked, checkboxSelectionUnselectRow ('Unselect
// row') once checked. A locator built with {name:'Select row'} stops
// resolving to anything the instant the click succeeds, so Playwright's own
// post-click re-verification (or a later re-query, e.g. .check()'s internal
// state check, or this helper's own isChecked()) finds zero elements and
// reports "Clicking the checkbox did not change its state" or hangs waiting
// for a name that will never come back — even though the click landed and
// the row really is selected (confirmed live: grid footer showed "1 row
// selected" while the name-based locator had already gone stale). Target the
// checkbox by MUI's stable cellCheckbox class instead, which does not depend
// on the accessible name / selection state.
async function selectInvoiceRow(page, row) {
  await expect(row).toBeVisible();
  const checkbox = row.locator('.MuiDataGrid-cellCheckbox input[type="checkbox"]');
  if (!(await checkbox.isChecked())) await checkbox.click();
  await expect(checkbox).toBeChecked();
}
// CreateNewInvoices.js fetches the outstanding-balance list ONCE per mount
// (a plain useEffect on []), computed server-side across every customer with
// a nonzero balance. Under the load this shared sandbox is under from
// concurrent activity, that computation can occasionally not yet reflect a
// transaction this same test committed moments earlier (observed live:
// "8 rows hidden" from other customers, zero rows for a search on a brand
// new, already-committed-and-verified-in-the-DB customer) — a fresh mount
// (re-navigate) picks up a fresh fetch. Retry the whole
// navigate+search+wait-for-row cycle rather than trusting one mount's fetch.
// Create invoices defaults "Work through" to the last day of the previous
// month (billing-period decision, 2026-11-28). This suite bills work dated
// today, so it sets the date to today's Phoenix billing day first.
const billingToday = () => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Phoenix',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
async function workThroughToday(page) {
  const box = page.getByLabel('Work through',{exact:true});
  await box.fill(billingToday());
  await expect(box).toHaveValue(billingToday());
}
async function findInvoiceRow(page, customer,entityId) {
  const row = page.getByRole('grid').getByRole('row').filter({hasText:customer.name});
  await expect(async () => {
    await page.goto(routes.createInvoice);
    if(entityId)await page.getByRole('combobox',{name:/Billing business/}).selectOption(String(entityId));
    await workThroughToday(page);
    await page.getByPlaceholder('Search by name or business').fill(customer.prefix);
    await expect(row).toBeVisible({timeout:5000});
  }).toPass({timeout:60000});
  return row;
}
async function finalize(page, customer, { duplicate=false, testInfo,entityId,expectedTotal='22.50' } = {}) {
  const row = await findInvoiceRow(page, customer,entityId);
  if (!duplicate) await expectGridValue(page,customer.name,'invoice_total',expectedTotal);
  await selectInvoiceRow(page, row);
  await page.getByLabel('Create CSV only').uncheck();
  await page.getByLabel('Lock and finalize selected invoices').check();
  await page.getByRole('button',{name:'Finalize invoices',exact:true}).click();
  const responsePromise = page.waitForResponse(r => r.url().includes('/invoices/create') && r.request().method() === 'POST');
  const downloadPromise = duplicate ? null : page.waitForEvent('download');
  await page.getByRole('dialog').getByRole('button',{name:/^Finalize \d+ invoices?$/}).click();
  const response = await responsePromise;
  const body = await response.json();
  if (body.fileLocation) rememberObject(customer.prefix,body.fileLocation);
  if (testInfo) await testInfo.attach(duplicate ? 'duplicate-result' : 'finalize-result',{body:JSON.stringify({status:body.status,message:body.message,skippedCustomers:body.skippedCustomers,fileLocation:body.fileLocation},null,2),contentType:'application/json'});
  expect(body.status,JSON.stringify(body)).toBe(200);
  if (downloadPromise) {
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.zip$/i);
    expect(await download.failure()).toBeNull();
    const file = await saveDownload(download);
    const entries = require('child_process').execFileSync('unzip',['-Z1',file],{encoding:'utf8'});
    expect(entries).toMatch(/\.pdf(?:\r?\n|$)/i);
    if (testInfo) await testInfo.attach('finalized-invoice.zip',{path:file,contentType:'application/zip'});
  }
  return body;
}
module.exports = { expectGridValue, expectGridValueInRow, invoicePreview, deleteCustomer, routes, workThroughToday, billingToday, choose, primaryAction, submit, openForm, closeForm, fillQuickFilter, createCustomer, createJob, addTransaction, billedCustomer, finalize };

// Scroll the real MUI grid horizontally to materialize a virtualized column.
// data-field is the public MUI grid column identifier, not a generated class.
// Re-derives the cell through a fresh grid-wide "[data-id=X] [data-field=Y]"
// lookup (rather than searching only inside the already-resolved row locator)
// because grids with a pinned checkbox-selection column render that column in
// a DOM section separate from the scrollable data columns; only a query from
// the grid root reaches both. Safe to key by data-id here because every grid
// this is used against (Customers, Transactions, Payments, WriteOffs,
// Retainers, Jobs, CreateInvoiceGrid) passes a real getRowId/idField.
async function expectGridValue(page, rowText, field, value) {
  const grid = page.getByRole('grid');
  const scroller = grid.locator('.MuiDataGrid-virtualScroller');
  const row = typeof rowText === 'string' ? page.getByRole('grid').getByRole('row').filter({hasText:rowText}) : rowText;
  const id = await row.getAttribute('data-id');
  const cell = grid.locator(`[role="row"][data-id="${id}"] [data-field="${field}"]`);
  await expectCellValue(page, scroller, cell, value);
}
// Wait for the requested row before measuring its virtualized columns. A
// search may still be loading when its input fill completes.
async function expectGridValueInRow(page, row, field, value, container = page) {
  await expect(row).toBeVisible();
  const grid = container.getByRole('grid');
  const scroller = grid.locator('.MuiDataGrid-virtualScroller');
  const cell = row.locator(`[data-field="${field}"]`);
  await expectCellValue(page, scroller, cell, value);
}
async function expectCellValue(page, scroller, cell, value) {
  const width = await scroller.evaluate(el => el.scrollWidth);
  for (let left=0; left<=width; left+=500) {
    await scroller.evaluate((el,x) => { el.scrollLeft=x; },left);
    if (await cell.count()) break;
    await page.waitForTimeout(50); // allow MUI's virtual window to paint
  }
  await expect(cell).toContainText(value);
  await scroller.evaluate(el => { el.scrollLeft=0; });
}
async function invoicePreview(page, customer, testInfo, {entityId,expectedTotal='22.50'} = {}) {
  const row = await findInvoiceRow(page, customer,entityId);
  await expectGridValue(page,customer.name,'invoice_total',expectedTotal);
  await selectInvoiceRow(page, row);
  await expect(page.getByLabel('Create CSV only')).toBeChecked();
  const downloadPromise = page.waitForEvent('download');
  const body = await submit(page,page,'/invoices/createInvoice/','Create CSV');
  rememberObject(customer.prefix,body.fileLocation);
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.zip$/i);
  expect(await download.failure()).toBeNull();
  const file = await saveDownload(download);
  const entries = require('child_process').execFileSync('unzip',['-Z1',file],{encoding:'utf8'}).trim().split('\n');
  expect(entries.some(name => name.endsWith('.csv'))).toBe(true);
  if (testInfo) await testInfo.attach('csv-preview.zip',{path:file,contentType:'application/zip'});
}
async function deleteCustomer(page, customer) {
  await page.goto(routes.customers);
  await page.getByPlaceholder('Search clients').fill(customer.prefix);
  await page.getByRole('row').filter({hasText:customer.name}).click();
  await page.getByRole('tab',{name:'Edit client'}).click();
  await expect(page.getByLabel('First name',{exact:true})).not.toHaveValue('');
  await page.getByRole('button',{name:'Delete client',exact:true}).click();
  await submit(page,page.getByRole('dialog',{name:'Delete client'}),'/customer/deleteCustomer/','Delete client');
  await expect(page).toHaveURL(/clients$/);
  await page.getByPlaceholder('Search clients').fill(customer.prefix);
  await expect(page.getByRole('row').filter({hasText:customer.name})).toHaveCount(0);
}
