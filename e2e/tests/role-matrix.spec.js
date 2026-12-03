const { test, expect } = require('../lib/fixtures');

// Financial pages, including credit transfers, are closed to employees; H3's
// correction suite independently covers manager, employee and both admin action
// permissions.
test.describe('Employee role gating', () => {
  test.use({ identity: 'employee' });

  test('employee navigation holds only their trackers and guarded financial pages stay protected', async ({ page }) => {
    await page.goto('/time-tracking/upload');
    const nav=page.getByRole('navigation',{name:'Primary navigation'});
    await expect(nav.getByRole('link',{name:'Upload time tracker',exact:true})).toBeVisible();
    await expect(nav.getByRole('link',{name:'Your trackers',exact:true})).toBeVisible();
    for(const group of ['Clients','Time & work','Billing','Payments & credits','Receivables','Reports','Settings'])await expect(nav.getByRole('button',{name:group,exact:true})).toHaveCount(0);
    await expect(nav.getByRole('link',{name:'Clients',exact:true})).toHaveCount(0);
    await expect(nav.getByRole('link',{name:'Credit transfers',exact:true})).toHaveCount(0);
    for (const path of ['/payments/transfers','/clients','/work/entries','/billing/invoices','/work/jobs','/customers/customersList','/transactions/customerTransactions','/jobs/jobsList','/invoices/invoices']) {
      await page.goto(path);
      await expect(page.getByRole('alert').filter({ hasText: 'Only managers, admins and super admins can open this page.' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Back to home', exact: true })).toBeVisible();
    }
  });

  test('the backend independently refuses a direct request, not just the frontend route guard', async ({ page }) => {
    // requireManagerOrAdmin (jwt-auth.js) returns 403 for any access_level
    // outside ['manager','admin','super admin','owner'] — 'employee' isn't
    // one of them. Hit the same endpoint the Customers list itself calls
    // (FetchCalls.js's fetchCustomers), bypassing the React page entirely, to
    // confirm the API enforces this on its own.
    const response = await page.request.get('http://127.0.0.1:8003/customer/activeCustomers/9001/90011', { headers: { Cookie: (await page.context().cookies()).map(c => `${c.name}=${c.value}`).join('; ') } });
    expect(response.status()).toBe(403);
    const body = await response.json();
    expect(body.message).toMatch(/unauthorized/i);
  });

  test('Time Tracking upload and history stay reachable', async ({ page }) => {
    await page.goto('/time-tracking/upload');
    await expect(page.getByRole('heading', { name: 'Upload time tracker', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Back to home', exact: true })).toHaveCount(0);

    await page.goto('/time-tracking/history');
    await expect(page.getByRole('heading', { name: 'Your trackers', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Back to home', exact: true })).toHaveCount(0);

    await page.getByRole('button',{name:'Account menu',exact:true}).click();await page.getByRole('menuitem',{name:'Home',exact:true}).click();await expect(page).toHaveURL('/time-tracking/upload');

    // Settings and Transaction Review ARE manager/admin-gated (unlike upload/
    // history), and Employee Trackers administration is a separate top-level
    // route also gated the same way — all three should refuse an employee.
    for (const path of ['/settings/tracker', '/work/review', '/time-tracking/trackingAdministration']) {
      await page.goto(path);
      await expect(page.getByRole('alert').filter({ hasText: 'Only managers, admins and super admins can open this page.' })).toBeVisible();
    }
  });
});
