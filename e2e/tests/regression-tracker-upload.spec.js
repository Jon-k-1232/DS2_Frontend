const { test, expect } = require('../lib/fixtures');
const { trackerBuffer } = require('../lib/tracker');
const { rows, literal } = require('../lib/db');
const { rememberObject } = require('../lib/storage');

// Regression: a tracker whose saved sheet range covered the whole sheet
// (A1:I1048576) took 60-108 s to validate, froze the server and ended in a 504.
const uploadPath = '/time-tracking/upload/9001/90013';
const healthURL = 'http://127.0.0.1:8003/healthz';
const isUpload = request => new URL(request.url()).pathname === uploadPath && request.method() === 'POST';
const entriesFor = prefix => rows(`SELECT user_id,is_processed,hold_reason,duration,timesheet_entry_id,timesheet_name FROM timesheet_entries WHERE account_id=9001 AND notes LIKE ${literal(prefix+'%')} ORDER BY timesheet_entry_id`);

async function openUpload(page) {
  await page.goto('/time-tracking/upload');
  await expect(page.getByRole('combobox',{name:'Submitting For'})).toContainText('Admin Person');
}
async function chooseFile(page, prefix, buffer) {
  await page.locator('input[type=file]').setInputFiles({name:`${prefix}.xlsx`,mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer});
  const button = page.getByRole('button',{name:`Submit ${prefix}.xlsx`,exact:true});
  await expect(button).toBeEnabled();
  return button;
}
async function upload(page, prefix, buffer) {
  const button = await chooseFile(page,prefix,buffer);
  const responsePromise = page.waitForResponse(r => isUpload(r.request()));
  await button.click();
  const response = await responsePromise;
  const body = await response.json();
  if (body.storedKey) rememberObject(prefix,body.storedKey);
  return {response,body};
}
async function probeHealth() {
  const startedAt = Date.now();
  try {
    const response = await fetch(healthURL,{signal:AbortSignal.timeout(5000)});
    await response.arrayBuffer();
    return {startedAt,status:response.status,ms:Date.now()-startedAt};
  } catch (error) {
    return {startedAt,status:error.name,ms:Date.now()-startedAt};
  }
}
// Durable ownership records of every tracker file stored for user 90013.
const storedUploads = () => rows(`SELECT s3_key FROM tracker_file_owners WHERE account_id=9001 AND s3_key LIKE '%/user_90013/%' ORDER BY s3_key`).map(row => row.s3_key);

test('a tracker whose sheet range covers the whole sheet uploads quickly without blocking the server', async ({page,prefix},testInfo) => {
  const {buffer,count} = trackerBuffer(prefix,{wholeSheetRange:true});
  await openUpload(page);
  const button = await chooseFile(page,prefix,buffer);
  const probes = [];
  let sentAt, answeredAt, probing, abandoned = false;
  // Probe from the moment the upload leaves until it is answered: a single early
  // probe could be served before the server begins reading the sheet. No probe
  // starts after the answer, which would say nothing about the validation.
  async function probeUntilAnswered() {
    while (answeredAt === undefined && !abandoned) {
      probes.push(await probeHealth());
      await new Promise(resolve => setTimeout(resolve,100)); // pace the probes
    }
  }
  // The request event starts the probes while the click is still in progress.
  page.on('request',request => { if (isUpload(request)) { sentAt = Date.now(); probing = probeUntilAnswered(); } });
  page.on('response',response => { if (isUpload(response.request())) answeredAt = Date.now(); });
  // requestfinished fires once the whole response body has arrived.
  const finished = page.waitForEvent('requestfinished',{predicate:isUpload,timeout:30000})
    .then(request => ({request,at:Date.now()}));
  let completed;
  try {
    [completed] = await Promise.all([finished,button.click()]);
    await probing;
  } finally { abandoned = true; }
  const response = await completed.request.response();
  const body = await response.json();
  if (body.storedKey) rememberObject(prefix,body.storedKey);
  const elapsed = completed.at - sentAt;
  await testInfo.attach('upload-timing',{body:JSON.stringify({elapsed,sentAt,answeredAt,probes,body},null,2),contentType:'application/json'});
  expect(response.status(),JSON.stringify(body)).toBe(201);
  await expect(page.getByRole('alert').filter({hasText:/validated and uploaded successfully/i})).toBeVisible();
  expect(elapsed,'upload POST duration through response completion, in ms').toBeLessThan(5000);
  expect(probes.filter(probe => probe.startedAt < answeredAt).length,'healthz probes begun before the upload was answered').toBeGreaterThan(0);
  for (const probe of probes) {
    expect(probe.status,`healthz during the upload: ${JSON.stringify(probes)}`).toBe(200);
    expect(probe.ms,`healthz during the upload: ${JSON.stringify(probes)}`).toBeLessThan(1000);
  }
  expect(Number(body.metadata.submittedForUserId)).toBe(90013);
  await expect.poll(() => entriesFor(prefix).length).toBe(count);
  for (const entry of entriesFor(prefix)) { expect(entry.user_id).toBe(90013); expect(entry.is_processed).toBe(false); expect(entry.duration).toBeGreaterThan(0); }
  await page.goto('/time-tracking/history');
  await expect(page.getByText(body.fileName,{exact:true})).toBeVisible();
});

test('a tracker with two blank Durations is refused with one error per bad row', async ({page,prefix},testInfo) => {
  const {buffer,blankRows} = trackerBuffer(prefix,{blankDurations:2});
  await openUpload(page);
  const {response,body} = await upload(page,prefix,buffer);
  await testInfo.attach('upload-result',{body:JSON.stringify({blankRows,body},null,2),contentType:'application/json'});
  expect(response.status(),JSON.stringify(body)).toBe(400);
  await expect(page.getByText('Validation Errors',{exact:true})).toBeVisible();
  const messages = page.getByRole('grid').locator('.MuiDataGrid-row [data-field="message"]');
  await expect(messages).toHaveCount(blankRows.length);
  for (const number of blankRows) {
    await expect(messages.filter({hasText:new RegExp(`\\brow\\s*#?\\s*${number}\\b`,'i')}).filter({hasText:/duration/i})).toHaveCount(1);
  }
  expect(entriesFor(prefix)).toHaveLength(0);
});

test('uploading the same tracker twice names the earlier file and saves nothing new', async ({page,prefix},testInfo) => {
  const {buffer,count} = trackerBuffer(prefix);
  await openUpload(page);
  const earlier = storedUploads();
  const first = await upload(page,prefix,buffer);
  expect(first.response.status(),JSON.stringify(first.body)).toBe(201);
  await expect(page.getByRole('alert').filter({hasText:/validated and uploaded successfully/i})).toBeVisible();
  await expect.poll(() => entriesFor(prefix).length).toBe(count);
  const saved = entriesFor(prefix);
  const names = [...new Set(saved.map(entry => entry.timesheet_name))];
  expect(names).toHaveLength(1);
  const added = () => storedUploads().filter(key => !earlier.includes(key));
  await expect.poll(added).toEqual([first.body.storedKey]);
  const stored = storedUploads();

  const second = await upload(page,prefix,buffer);
  await testInfo.attach('duplicate-result',{body:JSON.stringify(second.body,null,2),contentType:'application/json'});
  expect(second.response.status(),JSON.stringify(second.body)).toBe(409);
  // Count every alert in the upload panel before looking at its text, so a
  // second message fails the test however it is worded.
  const panel = page.locator('.MuiPaper-root').filter({has:page.getByRole('heading',{name:'Submit Your Time Tracker',exact:true})});
  const alerts = panel.getByRole('alert');
  await expect(alerts).toHaveCount(1);
  await expect(alerts).toContainText(/already uploaded as/i);
  await expect(alerts).toContainText(names[0]);
  await expect(alerts).toContainText('Nothing was saved');
  await expect(page.getByText('Validation Errors',{exact:true})).toHaveCount(0);
  expect(entriesFor(prefix)).toEqual(saved);
  // No second stored file or ownership record: this test still owns exactly one.
  expect(storedUploads()).toEqual(stored);
  expect(added()).toEqual([first.body.storedKey]);
});

test('a gateway timeout says the tracker may have been saved and links to Your trackers', async ({page,prefix}) => {
  const {buffer} = trackerBuffer(prefix);
  await openUpload(page);
  let intercepted = 0;
  // Transport-error injection only: the upload POST gets a proxy's HTML 504.
  await page.route(url => url.pathname === uploadPath, route => {
    if (route.request().method() !== 'POST') return route.fallback();
    intercepted++;
    return route.fulfill({
      status:504,
      contentType:'text/html',
      headers:{'access-control-allow-origin':'http://localhost:3003','access-control-allow-credentials':'true'},
      body:'<html><head><title>504 Gateway Time-out</title></head><body><h1>504 Gateway Time-out</h1></body></html>'
    });
  });
  const button = await chooseFile(page,prefix,buffer);
  const responsePromise = page.waitForResponse(r => isUpload(r.request()));
  await button.click();
  expect((await responsePromise).status()).toBe(504);
  const alert = page.getByRole('alert').filter({hasText:'The server took too long to answer. Your tracker may still have been saved'});
  await expect(alert).toBeVisible();
  expect(intercepted).toBe(1);
  const link = alert.getByRole('link',{name:'Your trackers',exact:true});
  await expect(link).toHaveAttribute('href','/time-tracking/history');
  await link.click();
  await expect(page).toHaveURL('/time-tracking/history');
  await expect(page.getByRole('heading',{name:'Time Tracker History',exact:true})).toBeVisible();
});
