/* eslint-disable testing-library/prefer-screen-queries, jest/valid-expect, jest/no-conditional-expect -- Playwright page locators and assertions. */
const { test, expect } = require('../lib/fixtures');
const { billedCustomer, createCustomer, finalize, openForm, closeForm, choose, submit, routes, expectGridValueInRow } = require('../lib/ui');
const { rows, literal } = require('../lib/db');

// Regression for the client page: one summary card for one business, with the tabs below it.
const tileNames = ['Current Balance','Outstanding Total','Charges This Cycle','Payments Since Last Bill','Current Retainer'];
const tileExplanations = {
  // Retainer draws are payments, so the breakdown no longer lists "Retainers applied this cycle" separately.
  'Current Balance': 'Payments not yet on a statement',
  // The tile explanations were rewritten to match the rolling-balance rules (help-text review, 2026-12-01).
  'Outstanding Total': "The net balance on the client's latest statement(s) for this business",
  'Charges This Cycle': 'Billable work and charges not yet on a statement',
  'Payments Since Last Bill': 'Net payments posted since the last statement',
  'Current Retainer': 'Unused retainer and prepayment funds now held'
};
const contactLabels = ['Company','Contact name','Cell / Email','Billing address','Billing address active','Mailing address','Mailing address active'];
const billingLabels = ['Billable','Last billed / Due','Last statement balance','Multiple outstanding','Outstanding total','Starting retainers'];
const recurringLabels = ['Recurring client','Recurring frequency','Billing day','Recurring amount','Recurring start','Recurring end'];
const quickActions = ['Enter time','Create invoices','Receive payment','Receive payment for this client','Recurring plans'];
const currency = /^-?\$\d{1,3}(,\d{3})*\.\d{2}$/;
const auditCaption = "This record covers all of this client's businesses.";

const exactly = text => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}$`);
const summary = page => page.getByRole('region',{name:'Client summary',exact:true});
// The card offers a toggle for up to four businesses, and a native select above that.
const toggle = page => summary(page).getByRole('group',{name:'Business',exact:true});
const businessSelect = page => summary(page).getByRole('combobox',{name:'Business',exact:true});
const choice = (page, business) => toggle(page).getByRole('button',{name:business.name,exact:true});
const tile = (page, name) => summary(page).getByRole('group',{name,exact:true});
// A section of the details band, found by its heading.
const section = (page, title) => summary(page).locator('section').filter({has:page.getByRole('heading',{name:title,exact:true})});
const valueOf = (scope, label) => scope.locator('dt').filter({hasText:exactly(label)}).locator('xpath=following-sibling::dd[1]');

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
// Works with either picker, so the number of businesses in the sandbox account does not matter.
async function expectSelected(page, business) {
  await expect(toggle(page).or(businessSelect(page))).toBeVisible();
  if (await businessSelect(page).count()) {
    await expect(businessSelect(page)).toHaveValue(String(business.billing_entity_id));
    return;
  }
  await expect(choice(page,business)).toHaveAttribute('aria-pressed','true');
  await expect(toggle(page).getByRole('button',{pressed:true})).toHaveCount(1);
}
// Gives the client page a directory of only these businesses, whatever else the sandbox account holds.
async function limitDirectory(page, businesses) {
  const ids = businesses.map(business => Number(business.billing_entity_id));
  await page.route(url => url.port === '8003' && url.pathname === '/billing-entities',async route => {
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({response,json:{...body,entities:body.entities.filter(entity => ids.includes(Number(entity.billing_entity_id)))}});
  });
}
// Columns far to the right are virtualized: scroll the grid until the header is rendered.
async function expectScrolledHeader(page, grid, name) {
  const header = grid.getByRole('columnheader',{name});
  const scroller = grid.locator('.MuiDataGrid-virtualScroller');
  await expect(async () => {
    const width = await scroller.evaluate(el => el.scrollWidth);
    for (let left=0; left<=width; left+=300) {
      await scroller.evaluate((el,x) => { el.scrollLeft=x; },left);
      await page.waitForTimeout(50); // allow MUI's virtual window to paint
      if (await header.count()) break;
    }
    await expect(header).toBeVisible({timeout:1000});
  }).toPass({timeout:20000});
}
// Opens the client without a business in the URL and waits for the automatic choice.
async function openOnBusiness(page, customer, business, tab='') {
  const path = `/clients/${customer.id}${tab}`;
  // A client opened without a tab lands on Statements.
  const landed = `/clients/${customer.id}${tab || '/statements'}`;
  await page.goto(path);
  await expect(page).toHaveURL(`${landed}?entityId=${business.billing_entity_id}`);
  await expectSelected(page,business);
}
async function expectNoQuickActions(page) {
  // Page-wide: the sidebar groups that hold pages of these names are collapsed on a client page.
  for (const name of quickActions) {
    await expect(page.getByRole('button',{name,exact:true}),name).toHaveCount(0);
    await expect(page.getByRole('link',{name,exact:true}),name).toHaveCount(0);
  }
}
async function expectNoAllBusinesses(page) {
  await expect(page.getByRole('button',{name:'All businesses',exact:true})).toHaveCount(0);
  await expect(page.getByRole('option',{name:'All businesses',exact:true})).toHaveCount(0);
  await expect(page.getByText('All businesses',{exact:true})).toHaveCount(0);
  await expect(page.getByRole('table',{name:'Balances by business'})).toHaveCount(0);
}
async function openTab(page, customer, name, path, business) {
  await page.getByRole('tab',{name,exact:true}).click();
  await expect(page).toHaveURL(`/clients/${customer.id}/${path}?entityId=${business.billing_entity_id}`);
  await expect(page.getByRole('tab',{name,exact:true})).toHaveAttribute('aria-selected','true');
}

test('a client opens on its only active business, with the summary card and details for it', async ({page,prefix},testInfo) => {
  test.setTimeout(180000);
  // The client's only activity sits outside the default business, so opening on the
  // account default would be wrong.
  const business = await addBusiness(page,prefix);
  expect(business.billing_entity_id).not.toBe(defaultBusiness().billing_entity_id);
  const customer = await billedCustomer(page,prefix,{entityId:business.billing_entity_id});
  for (const table of ['customer_jobs','customer_transactions']) {
    const filed = rows(`SELECT billing_entity_id FROM ${table} WHERE account_id=9001 AND customer_id=${customer.id}`);
    expect(filed.length,table).toBeGreaterThan(0);
    expect([...new Set(filed.map(row => row.billing_entity_id))],table).toEqual([business.billing_entity_id]);
  }
  await finalize(page,customer,{entityId:business.billing_entity_id,testInfo});

  await openOnBusiness(page,customer,business);
  const card = summary(page);
  await expect(card.getByRole('heading',{name:customer.name,exact:true})).toBeVisible();
  await expect(card.getByText('Active',{exact:true})).toBeVisible();
  // The creation form's default client type.
  await expect(card.getByText('Individual',{exact:true})).toBeVisible();
  await expect(card.getByText(`Client #${customer.id}`,{exact:true})).toBeVisible();
  const tabs = page.getByRole('tablist',{name:'Page sections'});
  const [cardBox,tabsBox] = [await card.boundingBox(), await tabs.boundingBox()];
  expect(tabsBox.y,'the tabs sit below the card').toBeGreaterThanOrEqual(cardBox.y+cardBox.height);

  // Five tiles, each with one amount in dollars and cents.
  const amounts = [];
  for (const name of tileNames) {
    await expect(tile(page,name)).toBeVisible();
    const amount = tile(page,name).getByText(currency);
    await expect(amount,name).toHaveCount(1);
    amounts.push(amount);
  }
  await expect(tile(page,'Current Balance')).toContainText('$22.50');
  await expect(tile(page,'Outstanding Total')).toContainText('$22.50');
  // Current Balance is the hero tile: first, wider, with the larger amount.
  const boxes = [], sizes = [];
  for (let i=0;i<tileNames.length;i++) {
    boxes.push(await tile(page,tileNames[i]).boundingBox());
    sizes.push(await amounts[i].evaluate(node => parseFloat(getComputedStyle(node).fontSize)));
  }
  for (let i=1;i<tileNames.length;i++) {
    expect(boxes[0].x,JSON.stringify(boxes)).toBeLessThan(boxes[i].x);
    expect(boxes[0].width,JSON.stringify(boxes)).toBeGreaterThan(boxes[i].width);
    expect(sizes[0],JSON.stringify(sizes)).toBeGreaterThan(sizes[i]);
  }
  for (const name of tileNames) {
    await tile(page,name).hover();
    await expect(page.getByRole('tooltip').filter({hasText:tileExplanations[name]}),name).toBeVisible();
    if (name === 'Current Balance') await expect(page.getByRole('tooltip').filter({hasText:'Retainers applied this cycle'}),name).toHaveCount(0);
  }

  const contact = section(page,'Contact');
  const billing = section(page,`Billing & balances (${business.name})`);
  const recurring = section(page,'Recurring plan');
  await expect(contact.locator('dt')).toHaveText(contactLabels);
  await expect(billing.locator('dt')).toHaveText(billingLabels);
  await expect(recurring.locator('dt')).toHaveText(recurringLabels);
  await expect(valueOf(contact,'Contact name')).toHaveText(customer.name);
  await expect(valueOf(contact,'Cell / Email')).toContainText(`${prefix.toLowerCase()}@example.com`);
  await expect(valueOf(contact,'Billing address')).toContainText('123 Sandbox Lane');
  await expect(valueOf(billing,'Billable')).toHaveText('Yes');
  await expect(valueOf(billing,'Last statement balance')).toHaveText('$22.50');
  await expect(valueOf(recurring,'Recurring client')).toHaveText('No');

  await card.getByRole('button',{name:'Hide details',exact:true}).click();
  for (const part of [contact,billing,recurring]) await expect(part).toHaveCount(0);
  const show = card.getByRole('button',{name:'Show details',exact:true});
  await expect(show).toHaveAttribute('aria-expanded','false');
  await expect(tile(page,'Current Balance')).toBeVisible();
  // The choice survives a reload.
  await page.reload();
  await expect(show).toBeVisible();
  await expect(contact).toHaveCount(0);
  await show.click();
  for (const part of [contact,billing,recurring]) await expect(part).toBeVisible();
  const hide = card.getByRole('button',{name:'Hide details',exact:true});
  await expect(hide).toHaveAttribute('aria-expanded','true');
  await expect(page.locator(`[id="${await hide.getAttribute('aria-controls')}"]`)).toBeVisible();
});

test('no tab offers quick actions or All businesses, and Statements holds the statement download', async ({page,prefix}) => {
  const customer = await createCustomer(page,prefix);
  const business = defaultBusiness();
  await openOnBusiness(page,customer,business);
  await expect(tile(page,'Current Balance')).toBeVisible();

  const from = page.getByLabel('Statement from',{exact:true});
  const to = page.getByLabel('to',{exact:true});
  const download = page.getByRole('button',{name:'Download Statement (PDF)',exact:true});
  for (const control of [from,to,download]) await expect(control).toBeVisible();
  await expect(summary(page).getByLabel('Statement from',{exact:true})).toHaveCount(0);

  await expectNoQuickActions(page);
  await expectNoAllBusinesses(page);
  for (const [name,path] of [['Work','work'],['Jobs','jobs'],['Receipts','receipts'],['Credits & retainers','credits']]) {
    await openTab(page,customer,name,path,business);
    await expect(download).toHaveCount(0);
    if (path === 'receipts') await expect(page.getByText('No receipts match this business.',{exact:true})).toBeVisible();
    await expectNoQuickActions(page);
    await expectNoAllBusinesses(page);
  }
});

test('switching business changes the URL and keeps the client card and the toggle focus', async ({page,prefix}) => {
  test.setTimeout(180000);
  const business = await addBusiness(page,prefix);
  const customer = await billedCustomer(page,prefix,{entityId:business.billing_entity_id});
  const other = defaultBusiness();
  // The focus check is about the toggle.
  await limitDirectory(page,[other,business]);
  await openOnBusiness(page,customer,business);
  await expect(toggle(page).getByRole('button')).toHaveCount(2);
  const heading = summary(page).getByRole('heading',{name:customer.name,exact:true});
  await expect(tile(page,'Current Balance')).toBeVisible();

  // Hold the next profile read so the loading state can be seen.
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const profileRead = url => url.pathname.includes('/customer/activeCustomers/customerByID/') && url.searchParams.get('entityId') === String(other.billing_entity_id);
  await page.route(profileRead,async route => { await gate; await route.fallback(); });
  try {
    await choice(page,other).click();
    await expect(page).toHaveURL(`/clients/${customer.id}/statements?entityId=${other.billing_entity_id}`);
    await expect(summary(page).getByRole('status',{name:'Loading balances'})).toBeVisible();
    await expect(summary(page).getByRole('status',{name:'Loading billing and balances'})).toBeVisible();
    await expect(summary(page).getByRole('status',{name:'Loading recurring plan'})).toBeVisible();
    await expect(heading).toBeVisible();
    await expect(valueOf(section(page,'Contact'),'Contact name')).toHaveText(customer.name);
    await expectSelected(page,other);
    await expect(choice(page,other)).toBeFocused();
  } finally { release(); }
  await expect(tile(page,'Current Balance')).toBeVisible();
  await expect(summary(page).getByRole('status')).toHaveCount(0);
  await expect(section(page,`Billing & balances (${other.name})`)).toBeVisible();
  await expect(heading).toBeVisible();
  await expect(choice(page,other)).toBeFocused();

  await choice(page,business).click();
  await expect(page).toHaveURL(`/clients/${customer.id}/statements?entityId=${business.billing_entity_id}`);
  await expect(heading).toBeVisible();
  await expectSelected(page,business);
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
  const contact = section(page,'Contact');
  await expect(valueOf(contact,'Contact name')).toHaveText(name);
  await expect(valueOf(contact,'Billing address')).toHaveText('—');
  await expect(valueOf(contact,'Mailing address')).toHaveText('—');
  await expect(contact.locator('dd').filter({hasText:/^\s*,\s*$/})).toHaveCount(0);
});

test('Audit record says it covers every business and requests no single one', async ({page,prefix}) => {
  const customer = await createCustomer(page,prefix);
  const business = defaultBusiness();
  const reads = [];
  page.on('request',request => {
    const url = new URL(request.url());
    if (url.port === '8003' && url.pathname.startsWith(`/auditRecord/customer/${customer.id}/`)) reads.push(url);
  });
  await openOnBusiness(page,customer,business,'/auditRecord');
  await expect(page.getByText(auditCaption,{exact:true})).toBeVisible();
  await expect(page.getByRole('table',{name:'Account history',exact:true})).toBeVisible();
  // The history and the printed records.
  expect(reads.length).toBeGreaterThanOrEqual(2);
  expect(reads.filter(url => url.searchParams.has('entityId')).map(String)).toEqual([]);
});

test('Statements starts with both invoice IDs hidden and offers both in Columns', async ({page,prefix},testInfo) => {
  test.setTimeout(180000);
  const customer = await billedCustomer(page,prefix);
  await finalize(page,customer,{testInfo});
  const [invoice] = rows(`SELECT invoice_number,billing_entity_id FROM customer_invoices WHERE account_id=9001 AND customer_id=${customer.id} AND parent_invoice_id IS NULL`);
  const [business] = rows(`SELECT billing_entity_id,name FROM billing_entities WHERE account_id=9001 AND billing_entity_id=${Number(invoice.billing_entity_id)}`);
  await openOnBusiness(page,customer,business,'/statements');
  const grid = page.getByRole('grid');
  await expect(grid.locator('[role="row"][data-id]')).toHaveCount(1);
  await expect(grid.getByText(invoice.invoice_number,{exact:true})).toBeVisible();

  const names = [/^(?:(?:client|customer) )?invoice id$/i,/^parent invoice id$/i];
  await page.getByRole('button',{name:'Select columns',exact:true}).click();
  for (const name of names) {
    const toggle = page.getByRole('checkbox',{name});
    await expect(toggle).not.toBeChecked();
    await toggle.check();
  }
  await page.keyboard.press('Escape');
  for (const name of names) await expectScrolledHeader(page,grid,name);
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
  await expectGridValueInRow(page,row,'current_amount','-$15.00');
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
  await expectSelected(page,business);
  await expect(valueOf(section(page,'Contact'),'Billing address')).toContainText('Scottsdale');
});

const intersects = (a, b) => Math.min(a.x+a.width,b.x+b.width) > Math.max(a.x,b.x) && Math.min(a.y+a.height,b.y+b.height) > Math.max(a.y,b.y);
async function expectApart(first, second) {
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();
  const [a,b] = [await first.boundingBox(), await second.boundingBox()];
  expect(intersects(a,b),`overlap: ${JSON.stringify({a,b})}`).toBe(false);
}

test('Work entries keeps the Billing business picker clear of the transaction search', async ({page}) => {
  await page.goto('/work/entries');
  const picker = page.getByRole('combobox',{name:'Billing business',exact:true});
  await expect(picker).toBeEnabled();
  const control = field => page.locator('.MuiFormControl-root').filter({has:field});
  const search = control(page.getByPlaceholder('Search transactions'));
  await expectApart(control(picker),search);
  // The floating label sits above its control's box, so measure it too.
  await expectApart(page.locator('label').filter({hasText:/^Billing business/}),search);
});
