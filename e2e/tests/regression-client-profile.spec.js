const { test, expect } = require('../lib/fixtures');
const { billedCustomer, createCustomer, finalize, openForm, closeForm, choose, submit, routes, expectGridValueInRow } = require('../lib/ui');
const { rows, literal } = require('../lib/db');

// Regression: the profile's four side-by-side tables were hidden unless a single
// business had been selected by hand.
const contactLabels = ['Company Name:','Name:','Billing Address:','Is Billing Address Active:','Mailing Address:','Is Mailing Address Active:','Cell:','Email:'];
const billingLabels = ['Billable:','Last Billed:','Invoice Due Date:','Last Statement Balance:','Multiple Outstanding Invoices:','Current Outstanding Invoices Total:'];
const balanceLabels = ['Starting Retainers/ Pre Payments:','Current Retainer/ Pre Payment:','Payments Since Last Bill:','Total Charges This Cycle:','Current Balance:'];
const recurringLabels = ['Recurring Client:','Frequency:','Billing Day:','Recurring Bill Amount:','Recurring Start Date:','Recurring End Date:'];

const exactly = text => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}$`);
const header = (page, label) => page.locator('th',{hasText:exactly(label)});
// A profile table is identified by one of its labels. The "Current Balance" hover
// text is itself a table, so the balance table is found by its first label.
const tableWith = (page, label) => page.getByRole('table').filter({has:header(page,label)});
const rowOf = (page, table, label) => table.locator('tr').filter({has:header(page,label)});
const valueOf = (page, table, label) => rowOf(page,table,label).locator('td');
const picker = page => page.getByRole('combobox',{name:'Billing business',exact:true});

function defaultBusiness() {
  const [business] = rows('SELECT billing_entity_id,name FROM billing_entities WHERE account_id=9001 AND is_default');
  expect(business).toBeTruthy();
  return business;
}
// A second business owned by this test's prefix, created through the settings page.
async function addBusiness(page, prefix) {
  await page.goto('/settings/entities/new');
  const name = `${prefix} Advisory`;
  const code = 'H'+Array.from(require('crypto').randomBytes(6),b => String.fromCharCode(65+b%26)).join('');
  await page.getByLabel('Business name',{exact:false}).fill(name);
  await page.getByLabel('Legal name',{exact:false}).fill(`${name} LLC`);
  await page.getByLabel('Invoice prefix',{exact:false}).fill(code);
  await page.getByLabel('Reason for change').fill('Separate synthetic business');
  const response = page.waitForResponse(r => r.url().endsWith('/billing-entities') && r.request().method() === 'POST');
  await page.getByRole('button',{name:'Save business',exact:true}).click();
  expect((await response).status()).toBe(200);
  await expect(page.getByText('Business saved.')).toBeVisible();
  const found = rows(`SELECT billing_entity_id,name,is_default FROM billing_entities WHERE account_id=9001 AND name=${literal(name)}`);
  expect(found).toHaveLength(1);
  expect(found[0].is_default).toBe(false);
  return found[0];
}
// Opens the client without a business in the URL and waits for the automatic choice.
async function openOnBusiness(page, customer, business, tab='') {
  const path = `/clients/${customer.id}${tab}`;
  await page.goto(path);
  await expect(page).toHaveURL(`${path}?entityId=${business.billing_entity_id}`);
  await expect(picker(page)).toHaveValue(String(business.billing_entity_id));
  await expect(picker(page).locator('option:checked')).toHaveText(business.name);
}
const intersects = (a, b) => Math.min(a.x+a.width,b.x+b.width) > Math.max(a.x,b.x) && Math.min(a.y+a.height,b.y+b.height) > Math.max(a.y,b.y);
async function expectApart(first, second) {
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();
  const [a,b] = [await first.boundingBox(), await second.boundingBox()];
  expect(intersects(a,b),`overlap: ${JSON.stringify({a,b})}`).toBe(false);
}
async function expectPickerClearOfTabs(page) {
  await expectApart(page.locator('label').filter({hasText:/^Billing business/}), page.getByRole('tablist',{name:'Page sections'}));
}

test('a client opens on its only active business with four labelled tables, and All businesses shows a balance table', async ({page,prefix}) => {
  test.setTimeout(180000);
  // The client's only work sits outside the default business, so opening on the
  // account default would be wrong.
  const business = await addBusiness(page,prefix);
  expect(business.billing_entity_id).not.toBe(defaultBusiness().billing_entity_id);
  const customer = await billedCustomer(page,prefix,{entityId:business.billing_entity_id});
  for (const table of ['customer_jobs','customer_transactions']) {
    const filed = rows(`SELECT billing_entity_id FROM ${table} WHERE account_id=9001 AND customer_id=${customer.id}`);
    expect(filed.length,table).toBeGreaterThan(0);
    expect([...new Set(filed.map(row => row.billing_entity_id))],table).toEqual([business.billing_entity_id]);
  }

  await openOnBusiness(page,customer,business);
  await expect(page.getByRole('heading',{name:customer.name,exact:true})).toBeVisible();
  await expectPickerClearOfTabs(page);

  const contact = tableWith(page,'Cell:');
  const billing = tableWith(page,'Billable:');
  const balance = tableWith(page,'Starting Retainers/ Pre Payments:');
  const recurring = tableWith(page,'Recurring Client:');
  const tables = [[contact,contactLabels],[billing,billingLabels],[balance,balanceLabels],[recurring,recurringLabels]];
  for (const [table,labels] of tables) {
    await expect(table).toBeVisible();
    await expect(table.locator('th')).toHaveText(labels);
    const weights = await table.locator('th').evaluateAll(cells => cells.map(cell => ({label:cell.textContent,weight:Number(getComputedStyle(cell).fontWeight)})));
    for (const {label,weight} of weights) expect(weight,`${label} is bold`).toBeGreaterThanOrEqual(600);
  }
  // Side by side, left to right, with aligned tops.
  const boxes = [];
  for (const [table] of tables) boxes.push(await table.boundingBox());
  for (let i=1;i<boxes.length;i++) {
    expect(boxes[i].x,JSON.stringify(boxes)).toBeGreaterThanOrEqual(boxes[i-1].x+boxes[i-1].width-1);
    expect(Math.abs(boxes[i].y-boxes[0].y),JSON.stringify(boxes)).toBeLessThanOrEqual(2);
  }
  await expect(valueOf(page,contact,'Name:')).toHaveText(customer.name);
  await expect(valueOf(page,contact,'Billing Address:')).toContainText('123 Sandbox Lane');
  await expect(valueOf(page,contact,'Email:')).toHaveText(`${prefix.toLowerCase()}@example.com`);
  await expect(valueOf(page,billing,'Billable:')).toHaveText('Yes');
  await expect(valueOf(page,recurring,'Recurring Client:')).toHaveText('No');

  await rowOf(page,balance,'Current Balance:').hover();
  const balanceTip = page.getByRole('tooltip').filter({hasText:'Retainers applied this cycle:'});
  await expect(balanceTip).toBeVisible();
  await expect(balanceTip).toContainText('Current Balance:');

  await picker(page).selectOption({label:'All businesses'});
  await expect(page).toHaveURL(`/clients/${customer.id}`);
  const all = page.getByRole('table',{name:'Balances by business'});
  await expect(all).toBeVisible();
  // The choice stays on All businesses rather than being defaulted again.
  await expect(picker(page)).toHaveValue('');
  await expect(balance).toHaveCount(0);
  const columns = ['Business','Billed','Next statement','Retainers','Receipt credit','Proposed payable'];
  await expect(all.locator('thead th')).toHaveText(columns);
  await expect(all.locator('tbody tr').filter({has:header(page,business.name)})).toHaveCount(1);
  const total = all.locator('tbody tr').last();
  await expect(total.locator('th').first()).toHaveText('Total');
  await expect(total.locator('th')).toHaveCount(columns.length);
  for (let i=1;i<columns.length;i++) await expect(total.locator('th').nth(i)).toHaveText(/^\$-?\d+\.\d{2}$/);
  await all.locator('thead th').filter({hasText:exactly('Billed')}).hover();
  await expect(page.getByRole('tooltip').filter({hasText:'statements that have already been issued'})).toBeVisible();
  const lines = (await page.locator('body').innerText()).split('\n');
  expect(lines.filter(line => /billed \$.* · next statement/i.test(line))).toEqual([]);
  await expectPickerClearOfTabs(page);
});

test('a client with no address shows a dash, never a bare comma', async ({page,prefix}) => {
  const name = `${prefix} No Address`;
  const dialog = await openForm(page,routes.customers,'Add client');
  await dialog.getByLabel('First Name',{exact:true}).fill(`${prefix} No`);
  await dialog.getByLabel('Last Name',{exact:true}).fill('Address');
  await dialog.getByLabel('Phone',{exact:true}).fill('6025550101');
  await dialog.getByLabel('Email',{exact:true}).fill(`${prefix.toLowerCase()}@example.com`);
  await submit(page,dialog,'/customer/createCustomer/');
  await closeForm(page);
  const [created] = rows(`SELECT customer_id FROM customers WHERE account_id=9001 AND display_name=${literal(name)}`);
  expect(created).toBeTruthy();

  // With no activity anywhere, the account's default business is chosen.
  await openOnBusiness(page,{id:created.customer_id},defaultBusiness());
  const contact = tableWith(page,'Cell:');
  const expectDashes = async () => {
    await expect(valueOf(page,contact,'Name:')).toHaveText(name);
    await expect(valueOf(page,contact,'Billing Address:')).toHaveText('—');
    await expect(valueOf(page,contact,'Mailing Address:')).toHaveText('—');
    await expect(contact.locator('td').filter({hasText:/^\s*,\s*$/})).toHaveCount(0);
  };
  await expectDashes();
  await picker(page).selectOption({label:'All businesses'});
  await expect(page.getByRole('table',{name:'Balances by business'})).toBeVisible();
  await expectDashes();
});

test('Statements lists the invoice ID and parent invoice ID columns and shows both by default', async ({page,prefix},testInfo) => {
  test.setTimeout(180000);
  const customer = await billedCustomer(page,prefix);
  await finalize(page,customer,{testInfo});
  const [invoice] = rows(`SELECT invoice_number,billing_entity_id FROM customer_invoices WHERE account_id=9001 AND customer_id=${customer.id} AND parent_invoice_id IS NULL`);
  const [business] = rows(`SELECT billing_entity_id,name FROM billing_entities WHERE account_id=9001 AND billing_entity_id=${Number(invoice.billing_entity_id)}`);
  await openOnBusiness(page,customer,business,'/statements');
  const grid = page.getByRole('grid');
  await expect(grid.locator('[role="row"][data-id]')).toHaveCount(1);
  await expect(grid.getByText(invoice.invoice_number,{exact:true})).toBeVisible();

  const names = [/^(customer )?invoice id$/i,/^parent invoice id$/i];
  await page.getByRole('button',{name:'Select columns',exact:true}).click();
  for (const name of names) await expect(page.getByRole('checkbox',{name})).toBeVisible();
  for (const name of names) await expect(page.getByRole('checkbox',{name})).toBeChecked();
  await page.keyboard.press('Escape');
  for (const name of names) await expect(grid.getByRole('columnheader',{name})).toBeVisible();
});

test('Credits & retainers shows the empty ledger message, then the ledger as the first grid', async ({page,prefix}) => {
  const customer = await createCustomer(page,prefix);
  const business = defaultBusiness();
  await openOnBusiness(page,customer,business,'/credits');
  const credits = page.getByRole('link',{name:'View client credits',exact:true});
  const empty = page.getByText(`No retainers or prepayments recorded for this client at ${business.name}.`,{exact:true});
  await expect(empty).toBeVisible();
  await expect(credits).toBeVisible();
  expect((await empty.boundingBox()).y).toBeLessThan((await credits.boundingBox()).y);
  await expect(page.getByRole('grid')).toHaveCount(0);
  await picker(page).selectOption({label:'All businesses'});
  await expect(page.getByText('No retainers or prepayments recorded for this client.',{exact:true})).toBeVisible();

  const dialog = await openForm(page,routes.retainers,'New Retainer');
  await choose(page,dialog,'Select Client',customer.name);
  await choose(page,dialog,'Select Team Member','Admin Person');
  await choose(page,dialog,'Form Of Payment','Cash');
  await dialog.getByLabel('Payment Amount',{exact:true}).fill('15');
  await dialog.getByLabel('Label of Retainer Or Payment').fill(prefix);
  await choose(page,dialog,'Type of Hold','Retainer');
  await dialog.getByLabel('Note',{exact:true}).fill(prefix);
  await submit(page,dialog,'/retainers/create');
  await closeForm(page);

  await openOnBusiness(page,customer,business,'/credits');
  const grid = page.getByRole('grid').first();
  const row = grid.locator('[role="row"][data-id]');
  await expect(row).toHaveCount(1);
  expect((await grid.boundingBox()).y).toBeLessThan((await credits.boundingBox()).y);
  await expectGridValueInRow(page,row,'current_amount','-15.00');
  await expect(page.getByText(/No retainers or prepayments recorded for this client/)).toHaveCount(0);
});

test('Receipts has both section links, and saving Edit client returns to Statements on the same business', async ({page,prefix}) => {
  const customer = await createCustomer(page,prefix);
  const business = defaultBusiness();
  await openOnBusiness(page,customer,business,'/receipts');
  const sections = page.getByRole('navigation',{name:'Client receipt sections'});
  const applications = sections.getByRole('link',{name:'Payment applications',exact:true});
  const receipts = sections.getByRole('link',{name:'Receipts',exact:true});
  await expect(page.getByRole('heading',{name:'Payment applications and legacy entries',exact:true})).toBeVisible();
  await expect(page.getByRole('region',{name:'Receipts',exact:true}).getByRole('heading',{name:'Payment receipts',exact:true})).toBeVisible();
  await receipts.click();
  await expect(page).toHaveURL(/#receipts$/);
  await expect(page.getByRole('heading',{name:'Payment receipts',exact:true})).toBeInViewport();
  await applications.click();
  await expect(page).toHaveURL(/#payment-applications$/);
  await expect(page.getByRole('heading',{name:'Payment applications and legacy entries',exact:true})).toBeInViewport();

  await page.getByRole('tab',{name:'Edit client',exact:true}).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${customer.id}/edit\\?entityId=${business.billing_entity_id}`));
  const city = page.getByLabel('City',{exact:true});
  await expect(city).toHaveValue('Phoenix');
  await city.fill('Scottsdale');
  await submit(page,page,'/customer/updateCustomer/','Submit Edit');
  await expect(page).toHaveURL(new RegExp(`/clients/${customer.id}/statements\\?entityId=${business.billing_entity_id}$`));
  await expect(picker(page)).toHaveValue(String(business.billing_entity_id));
  await expect(valueOf(page,tableWith(page,'Cell:'),'Billing Address:')).toContainText('Scottsdale');
});

test('Work entries keeps the Billing business picker clear of the transaction search', async ({page}) => {
  await page.goto('/work/entries');
  await expect(picker(page)).toBeEnabled();
  const control = field => page.locator('.MuiFormControl-root').filter({has:field});
  const search = control(page.getByPlaceholder('Search transactions'));
  await expectApart(control(picker(page)),search);
  // The floating label sits above its control's box, so measure it too.
  await expectApart(page.locator('label').filter({hasText:/^Billing business/}),search);
});
