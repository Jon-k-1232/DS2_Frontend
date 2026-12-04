const { test, expect } = require('../lib/fixtures');
const { billedCustomer, createCustomer, finalize, routes, openForm, closeForm, choose, submit, expectGridValue, expectGridValueInRow, fillQuickFilter } = require('../lib/ui');
const { rows } = require('../lib/db');

test('payment, write-off, positive reversal and original-payment refusal refresh grids', async ({page,prefix}) => {
  const c = await billedCustomer(page,prefix);
  await finalize(page,c);
  const [invoice] = rows(`SELECT invoice_number FROM customer_invoices WHERE account_id=9001 AND customer_id=${c.id} AND parent_invoice_id IS NULL`);
  let d = await openForm(page,routes.payments,'Add payment');
  await choose(page,d,'Select client',c.name);
  await d.getByRole('combobox',{name:'Select invoice for invoice payment',exact:true}).fill(invoice.invoice_number);
  await page.getByRole('option').filter({hasText:invoice.invoice_number}).click();
  await choose(page,d,'Select team member','Admin Person');
  await choose(page,d,'Form of payment','Check');
  await d.getByLabel('Payment reference number').fill(prefix);
  await d.getByLabel('Payment amount',{exact:true}).fill('5');
  await submit(page,d,'/payments/createPayment/');
  await closeForm(page);
  // No reload: the mounted grid must refresh after the mutation.
  await page.getByPlaceholder('Search payments').fill(prefix);
  await expectGridValue(page,c.name,'payment_amount','-$5.00');
  const [payment] = rows(`SELECT payment_id,payment_amount FROM customer_payments WHERE account_id=9001 AND customer_id=${c.id}`);
  expect(Number(payment.payment_amount)).toBe(-5);

  d = await openForm(page,routes.writeoffs,'Add write-off');
  await choose(page,d,'Select client',c.name);
  await d.getByRole('combobox',{name:'Select prior invoice'}).fill(invoice.invoice_number);
  await page.getByRole('option').filter({hasText:invoice.invoice_number}).click();
  await d.getByLabel('Reason for write-off').fill(`${prefix} courtesy`);
  await d.getByLabel('Write-off amount').fill('2');
  await submit(page,d,'/writeOffs/createWriteOffs/');
  await closeForm(page);
  await page.getByPlaceholder('Search write-offs').fill(prefix);
  await expectGridValue(page,c.name,'writeoff_amount','$2.00');

  await page.goto(routes.payments);
  await page.getByPlaceholder('Search payments').fill(prefix);
  await page.getByRole('row').filter({hasText:prefix}).click();
  await page.getByRole('tab',{name:'Reverse payment (NSF)',exact:true}).click();
  await page.getByLabel('Reason',{exact:true}).fill(`${prefix} NSF returned check`);
  await submit(page,page,'/payments/reversePayment/','Reverse payment');
  await expect(page).toHaveURL(/receipts\/legacy$/);
  await page.getByPlaceholder('Search payments').fill(prefix);
  const reversal = rows(`SELECT payment_id,payment_amount FROM customer_payments WHERE account_id=9001 AND customer_id=${c.id} AND payment_amount>0`);
  expect(reversal).toHaveLength(1);
  expect(Number(reversal[0].payment_amount)).toBe(5);
  const reversalRow = page.locator(`[role="row"][data-id="${reversal[0].payment_id}"]`);
  await expect(reversalRow).toBeVisible();
  await expectGridValue(page,reversalRow,'payment_amount','5.00');
  const original = page.locator(`[role="row"][data-id="${payment.payment_id}"]`);
  await original.click();
  await page.getByRole('tab', { name: 'Delete payment', exact: true }).click();
  await page.getByRole('button',{name:'Delete payment',exact:true}).click();
  const refusalPromise = page.waitForResponse(r => r.url().includes('/payments/deletePayment/') && r.request().method()==='DELETE');
  await page.getByRole('dialog').getByRole('button',{name:'Delete payment',exact:true}).click();
  const refusal = await (await refusalPromise).json();
  expect(refusal.status).not.toBe(200);
  expect(refusal.message).toMatch(/newer|revers|billed|latest/i);
  await expect(page.getByRole('alert')).toContainText(refusal.message);
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Delete payment',exact:true})).toBeEnabled();
  expect(rows(`SELECT payment_id FROM customer_payments WHERE account_id=9001 AND payment_id=${payment.payment_id}`)).toHaveLength(1);
  // Original issue remains $22.50. Live debt is $22.50 - $5 - $2 + $5 = $20.50.
  const [parent] = rows(`SELECT customer_invoice_id,remaining_balance_on_invoice FROM customer_invoices WHERE account_id=9001 AND customer_id=${c.id} AND parent_invoice_id IS NULL`);
  expect(Number(parent.remaining_balance_on_invoice)).toBe(22.5);
  const [latest] = rows(`SELECT remaining_balance_on_invoice FROM customer_invoices WHERE account_id=9001 AND customer_id=${c.id} AND parent_invoice_id=${parent.customer_invoice_id} ORDER BY customer_invoice_id DESC LIMIT 1`);
  expect(Number(latest.remaining_balance_on_invoice)).toBe(20.5);
  await page.goto(routes.invoices);
  await page.getByPlaceholder('Search invoices').fill(invoice.invoice_number);
  const parentRow = page.locator(`[role="row"][data-id="${parent.customer_invoice_id}"]`);
  await expectGridValueInRow(page,parentRow,'remaining_balance_on_invoice','22.50');

});

test('create a negative retainer credit and delete it through the UI', async ({page,prefix}) => {
  const c = await createCustomer(page,prefix);
  const d = await openForm(page,routes.retainers,'Add retainer');
  await choose(page,d,'Select client',c.name);
  await choose(page,d,'Form of payment','Cash');
  await d.getByLabel('Payment amount',{exact:true}).fill('25');
  await d.getByLabel('Label of retainer or payment').fill(prefix);
  await choose(page,d,'Type of hold','Retainer');
  await d.getByLabel('Note',{exact:true}).fill(prefix);
  const saved = await submit(page,d,'/retainers/create');
  await expect(d).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText(saved.message);
  await fillQuickFilter(page, prefix);
  const row = page.getByRole('row').filter({hasText:prefix});
  await expectGridValue(page,row,'current_amount','$25.00');
  const [retainer] = rows(`SELECT current_amount FROM customer_retainers_and_prepayments WHERE account_id=9001 AND customer_id=${c.id}`);
  expect(Number(retainer.current_amount)).toBe(-25);
  await row.click();
  await page.getByRole('tab', { name: 'Delete retainer', exact: true }).click();
  await page.getByRole('button',{name:'Delete retainer',exact:true}).click();
  await submit(page,page.getByRole('dialog'),'/retainers/delete','Delete retainer');
  await expect(page).toHaveURL(/retainers$/);
  await fillQuickFilter(page, prefix);
  await expect(page.getByRole('row').filter({hasText:prefix})).toHaveCount(0);
  await require('../lib/ui').deleteCustomer(page,c);
});

test('current-cycle write-off jobs search on demand, recover from a failed lookup and preserve the selected amount',async({page,prefix})=>{
  const c=await billedCustomer(page,prefix);
  const [job]=rows(`SELECT customer_job_id FROM customer_transactions WHERE account_id=9001 AND customer_id=${c.id} ORDER BY transaction_id DESC LIMIT 1`);
  const profiles=[];let fail=true;
  page.on('request',request=>{if(request.url().includes('/customer/activeCustomers/customerByID/'))profiles.push(new URL(request.url()));});
  await page.route('**/jobs/getActiveCustomerJobs/**',async route=>{
    if(fail && new URL(route.request().url()).searchParams.get('currentCycle')==='true')return route.fulfill({status:500,json:{status:500,message:'Temporary current-cycle lookup failure'}});
    return route.continue();
  });
  const d=await openForm(page,routes.writeoffs,'Add write-off');
  const invoiceLoad=page.waitForResponse(r=>r.url().includes(`/customer/activeCustomers/customerByID/9001/90013/${c.id}`)&&new URL(r.url()).searchParams.get('section')==='invoices');
  await choose(page,d,'Select client',c.name);
  expect(Object.keys(await (await invoiceLoad).json()).sort()).toEqual(['customerInvoiceData','status']);
  await expect(d.getByText('Temporary current-cycle lookup failure')).toBeVisible();
  fail=false;
  const lookup=page.waitForResponse(r=>r.url().includes('/jobs/getActiveCustomerJobs/')&&new URL(r.url()).searchParams.get('search')===String(job.customer_job_id));
  const picker=d.getByRole('combobox',{name:'Select current cycle job'});await picker.fill(String(job.customer_job_id));
  const response=await lookup;expect(new URL(response.url()).searchParams.get('entityId')).toBeTruthy();
  const choices=(await response.json()).activeCustomerJobData.activeCustomerJobs;expect(choices.length).toBeLessThanOrEqual(100);
  expect(Number(choices.find(j=>j.customer_job_id===job.customer_job_id).total_transaction)).toBe(22.5);
  await page.getByRole('option').filter({hasText:`(#${job.customer_job_id})`}).click();await expect(picker).toHaveValue(/Current Cycle:\$22.50/);
  await d.getByLabel('Reason for write-off').fill(`${prefix} current cycle courtesy`);await d.getByLabel('Write-off amount').fill('2');
  await submit(page,d,'/writeOffs/createWriteOffs/');
  const [saved]=rows(`SELECT customer_job_id,customer_invoice_id,writeoff_amount FROM customer_writeoffs WHERE account_id=9001 AND customer_id=${c.id}`);
  expect(saved.customer_job_id).toBe(job.customer_job_id);expect(saved.customer_invoice_id).toBeNull();expect(Number(saved.writeoff_amount)).toBe(-2);
  expect(profiles.length).toBeGreaterThan(0);expect(profiles.every(url=>url.searchParams.get('section')==='invoices')).toBeTruthy();
});
