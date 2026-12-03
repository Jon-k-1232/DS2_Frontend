const { test, expect } = require('../lib/fixtures');
const { openForm, submit, closeForm, choose, fillQuickFilter } = require('../lib/ui');
const { rows, literal } = require('../lib/db');

// IMPORTANT Playwright quirk: test.fixme(condition, reason) called directly
// inside a test.describe() body marks EVERY test in that ENTIRE describe
// block as fixme — including ones declared before the call — not just the
// next test() (confirmed empirically). Any fixme'd test in this file must
// therefore live in its own single-test describe so it can't swallow its
// neighbors.
//
// None of the three underlying tables (customer_job_categories,
// customer_job_types, customer_general_work_descriptions) has a unique
// constraint on its name column, and none of the three create routers
// (jobCategories-router.js, jobType-router.js, workDescriptions-router.js)
// checks for an existing duplicate before inserting — confirmed by reading
// all three. So "duplicate-name refusal shown in the UI where the backend
// refuses it" does not apply to any of these three master-data types: the
// backend does not refuse a duplicate name. The Job Categories test below
// verifies the real (non-refusing) behavior instead of asserting a refusal
// that would never happen.

test.describe('Job Categories', () => {
  test('add a job category, confirm no duplicate-name refusal exists, then delete', async ({ page, prefix }) => {
    const name = `${prefix} Category`;
    let dialog = await openForm(page, '/settings/job-categories', 'Add job category');
    await dialog.getByLabel('New job category', { exact: true }).fill(name);
    await submit(page, dialog, '/jobCategories/createJobCategory/');
    await closeForm(page);
    // This grid (DataGridTable, pageSize=5) now carries ~20 pre-existing rows
    // from concurrent activity on this shared sandbox — without narrowing,
    // a freshly-created row (sorted after all of them) can land on a page
    // that isn't shown by default. Quick-filter to just this run's prefix.
    await fillQuickFilter(page, prefix);
    const row = page.getByRole('row').filter({ hasText: name });
    await expect(row).toBeVisible();
    const created = () => rows(`SELECT customer_job_category_id, is_job_category_active FROM customer_job_categories WHERE account_id=9001 AND customer_job_category=${literal(name)} ORDER BY customer_job_category_id`);
    expect(created()).toHaveLength(1);
    expect(created()[0].is_job_category_active).toBe(true);

    // Submitting the identical name again succeeds a second time rather than
    // being refused — real behavior given no uniqueness is enforced anywhere.
    dialog = await openForm(page, '/settings/job-categories', 'Add job category');
    await dialog.getByLabel('New job category', { exact: true }).fill(name);
    await submit(page, dialog, '/jobCategories/createJobCategory/');
    await closeForm(page);
    await fillQuickFilter(page, prefix);
    expect(created()).toHaveLength(2);

    // DeleteJobCategory.js's button and confirmation once said "Job Type"
    // (copy/pasted from DeleteJobTypes.js). Assert they name the job category.
    await row.first().click();
    await page.getByRole('tab', { name: 'Delete job category', exact: true }).click();
    await expect(page).toHaveURL(/settings\/job-categories\/\d+\/delete$/);
    await expect(page.getByRole('region', { name: 'Job category details', exact: true })).toContainText(name);
    await expect(page.locator('dt:text-is("Created by") + dd')).toContainText('Admin Person');
    const deleteButton = page.getByRole('button', { name: 'Delete job category', exact: true });
    await expect(deleteButton).toBeVisible();
    await deleteButton.click();
    await expect(page.getByRole('dialog')).toContainText(`Delete the job category “${name}”?`);
    await submit(page, page.getByRole('dialog'), '/jobCategories/deleteJobCategory/', 'Delete job category');
    await expect(page).toHaveURL(/settings\/job-categories$/);
    await fillQuickFilter(page, prefix);
    await expect(page.getByRole('row').filter({ hasText: name })).toHaveCount(1); // one of the two duplicates remains
  });
});

test.describe('Job Categories: edit', () => {
  test('edit a job category through the UI', async ({ page, prefix }) => {
    const name = `${prefix} Category`;
    const renamed = `${prefix} Category Renamed`;
    const dialog = await openForm(page, '/settings/job-categories', 'Add job category');
    await dialog.getByLabel('New job category', { exact: true }).fill(name);
    await submit(page, dialog, '/jobCategories/createJobCategory/');
    await closeForm(page);
    await fillQuickFilter(page, prefix);
    await page.getByRole('row').filter({ hasText: name }).click();
    await expect(page).toHaveURL(/settings\/job-categories\/\d+\/edit$/);
    await expect(page.getByLabel('New job category', { exact: true })).toHaveValue(name);
    await page.getByLabel('New job category', { exact: true }).fill(renamed);
    await submit(page, page, '/jobCategories/updateJobCategory/', 'Save job category');
    await expect(page).toHaveURL(/settings\/job-categories$/);
    await fillQuickFilter(page, prefix);
    await expect(page.getByRole('row').filter({ hasText: renamed })).toBeVisible();
  });
});

async function addCategory(page, name) {
  const dialog = await openForm(page, '/settings/job-categories', 'Add job category');
  await dialog.getByLabel('New job category', { exact: true }).fill(name);
  await submit(page, dialog, '/jobCategories/createJobCategory/');
  await closeForm(page);
}

test.describe('Job Types', () => {
  test('add and delete a job type through the UI', async ({ page, prefix }) => {
    const categoryName = `${prefix} Category`;
    await addCategory(page, categoryName);

    const typeName = `${prefix} Type`;
    const dialog = await openForm(page, '/settings/job-types', 'Add job type');
    await dialog.getByLabel('Job description', { exact: true }).fill(typeName);
    await choose(page, dialog, 'Job category', categoryName);
    await dialog.getByLabel('Book rate', { exact: true }).fill('150');
    await dialog.getByLabel('Estimated time in hours', { exact: true }).fill('3');
    await submit(page, dialog, '/jobTypes/createJobType/');
    await closeForm(page);
    await fillQuickFilter(page, prefix);
    const row = page.getByRole('row').filter({ hasText: typeName });
    await expect(row).toBeVisible();
    const [created] = rows(`SELECT job_type_id, is_job_type_active, book_rate, estimated_straight_time FROM customer_job_types WHERE account_id=9001 AND job_description=${literal(typeName)}`);
    expect(created).toBeTruthy();
    expect(created.is_job_type_active).toBe(true);
    expect(Number(created.book_rate)).toBe(150);
    expect(Number(created.estimated_straight_time)).toBe(3);

    await row.click();
    await page.getByRole('tab', { name: 'Delete job type', exact: true }).click();
    await expect(page).toHaveURL(/settings\/job-types\/\d+\/delete$/);
    await expect(page.getByRole('region', { name: 'Job type details', exact: true })).toContainText(typeName);
    await expect(page.locator('dt:text-is("Created by") + dd')).toContainText('Admin Person');
    await page.getByRole('button', { name: 'Delete job type', exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText(`Delete the job type “${typeName}”?`);
    await submit(page, page.getByRole('dialog'), '/jobTypes/deleteJobType/', 'Delete job type');
    await expect(page).toHaveURL(/settings\/job-types$/);
    await fillQuickFilter(page, prefix);
    await expect(page.getByRole('row').filter({ hasText: typeName })).toHaveCount(0);
  });
});

test.describe('Job Types: edit', () => {
  test('edit a job type through the UI', async ({ page, prefix }) => {
    const categoryName = `${prefix} Category`;
    await addCategory(page, categoryName);
    const typeName = `${prefix} Type`;
    const renamed = `${prefix} Type Renamed`;
    const dialog = await openForm(page, '/settings/job-types', 'Add job type');
    await dialog.getByLabel('Job description', { exact: true }).fill(typeName);
    await choose(page, dialog, 'Job category', categoryName);
    await submit(page, dialog, '/jobTypes/createJobType/');
    await closeForm(page);
    await fillQuickFilter(page, prefix);
    await page.getByRole('row').filter({ hasText: typeName }).click();
    await expect(page).toHaveURL(/settings\/job-types\/\d+\/edit$/);
    // The edit page also shows the read-only "Job type details" card, whose
    // <dd> is labelled "Job description" too — target the editable textbox.
    await expect(page.getByRole('textbox', { name: 'Job description', exact: true })).toHaveValue(typeName);
    await page.getByRole('textbox', { name: 'Job description', exact: true }).fill(renamed);
    await submit(page, page, '/jobTypes/updateJobType/', 'Save job type');
    await expect(page).toHaveURL(/settings\/job-types$/);
    await fillQuickFilter(page, prefix);
    await expect(page.getByRole('row').filter({ hasText: renamed })).toBeVisible();
  });
});

test.describe('Work Descriptions', () => {
  test('add and delete a work description through the UI', async ({ page, prefix }) => {
    const name = `${prefix} Work Description`;
    const dialog = await openForm(page, '/settings/work-descriptions', 'Add work description');
    await dialog.getByLabel('Generalized work description', { exact: true }).fill(name);
    await dialog.getByLabel('Estimated time for task', { exact: true }).fill('2');
    await submit(page, dialog, '/workDescriptions/createWorkDescription/');
    await closeForm(page);
    // This grid also now carries ~20 pre-existing rows from concurrent
    // activity on this shared sandbox (pageSize=5) — narrow before looking.
    await fillQuickFilter(page, prefix);
    const row = page.getByRole('row').filter({ hasText: name });
    await expect(row).toBeVisible();
    const [created] = rows(`SELECT general_work_description_id, is_general_work_description_active, estimated_time FROM customer_general_work_descriptions WHERE account_id=9001 AND general_work_description=${literal(name)}`);
    expect(created).toBeTruthy();
    expect(created.is_general_work_description_active).toBe(true);
    expect(Number(created.estimated_time)).toBe(2);

    await row.click();
    await page.getByRole('tab', { name: 'Delete work description', exact: true }).click();
    await expect(page).toHaveURL(/settings\/work-descriptions\/\d+\/delete$/);
    await expect(page.getByRole('region', { name: 'Work description details', exact: true })).toContainText(name);
    await expect(page.locator('dt:text-is("Created by") + dd')).toContainText('Admin Person');
    await page.getByRole('button', { name: 'Delete work description', exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText(`Delete the work description “${name}”?`);
    await submit(page, page.getByRole('dialog'), '/workDescriptions/deleteWorkDescription/', 'Delete work description');
    await expect(page).toHaveURL(/settings\/work-descriptions$/);
    await fillQuickFilter(page, prefix);
    await expect(page.getByRole('row').filter({ hasText: name })).toHaveCount(0);
  });
});

test.describe('Work Descriptions: edit', () => {
  test('edit a work description through the UI', async ({ page, prefix }) => {
    const name = `${prefix} Work Description`;
    const renamed = `${prefix} Work Description Renamed`;
    const dialog = await openForm(page, '/settings/work-descriptions', 'Add work description');
    await dialog.getByLabel('Generalized work description', { exact: true }).fill(name);
    await dialog.getByLabel('Estimated time for task', { exact: true }).fill('2');
    await submit(page, dialog, '/workDescriptions/createWorkDescription/');
    await closeForm(page);
    await fillQuickFilter(page, prefix);
    await page.getByRole('row').filter({ hasText: name }).click();
    await expect(page).toHaveURL(/settings\/work-descriptions\/\d+\/edit$/);
    await expect(page.getByLabel('Generalized work description', { exact: true })).toHaveValue(name);
    await page.getByLabel('Generalized work description', { exact: true }).fill(renamed);
    await submit(page, page, '/workDescriptions/updateWorkDescription/', 'Save work description');
    await expect(page).toHaveURL(/settings\/work-descriptions$/);
    await fillQuickFilter(page, prefix);
    await expect(page.getByRole('row').filter({ hasText: renamed })).toBeVisible();
  });
});

test.describe('Work Descriptions: failed submission', () => {
  // FIXED: AddWorkDescription.js:23 used to call setPostStatus() with no
  // argument (instead of setPostStatus(postedItem)) right after every
  // submit, so a failed create never showed its error Alert — the sibling
  // Add forms (NewJobCategory.js, NewJobType.js) always called
  // setPostStatus(postedItem) correctly. Reproduced with a fractional
  // "Estimated time for task" (estimated_time is an integer column with no
  // rounding in restoreDataTypesWorkDescriptionTableOnCreate, so Postgres
  // rejects the insert) and confirmed via network response below.
  test('a failed submission shows its error message', async ({ page, prefix }) => {
    const name = `${prefix} Bad Work Description`;
    const dialog = await openForm(page, '/settings/work-descriptions', 'Add work description');
    await dialog.getByLabel('Generalized work description', { exact: true }).fill(name);
    await dialog.getByLabel('Estimated time for task', { exact: true }).fill('1.5');
    const responsePromise = page.waitForResponse(r => r.url().includes('/workDescriptions/createWorkDescription/') && r.request().method() === 'POST');
    await dialog.getByRole('button', { name: 'Save work description', exact: true }).click();
    const body = await (await responsePromise).json();
    expect(body.status).not.toBe(200);
    await expect(dialog.getByRole('alert')).toContainText(body.message);
  });
});
