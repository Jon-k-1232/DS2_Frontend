// Keep in sync with DEFAULT_PAGE_SIZE in src/Components/DataGrids/pageSizes.js (an ES module, so not required here).
const DEFAULT_PAGE_SIZE=25;
const {test,expect}=require('../lib/fixtures');
const {rows}=require('../lib/db');
const audit=()=>rows('SELECT count(*)::int AS events,max(event_id)::text AS last FROM audit_events WHERE account_id=9001');
// 'New payments' and 'All payments' carry a count badge (max 999, shown as '999+') when the count is positive.
const escape=text=>text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const tabName=label=>['New payments','All payments'].includes(label)?new RegExp(`^${escape(label)}(\\s*\\d+\\+?)?$`):label;
const tabByName=(page,label)=>page.getByRole('tab',{name:tabName(label),exact:true});
for(const [tab,status,message] of [
 ['New payments','new','No new payments to review. Use Upload to add a payment file.'],
 ['Processed','processed','No processed payments for this month. Choose another month to see earlier payments.'],
 ['All payments','all','No imported payments. Use Upload to add a payment file.']
])test(`payment imports ${status}: errors are visible, reload recovers, and no money is written`,async({page})=>{
 const before=audit();let failed=true;
 await page.route('**/pending-payments/list/**',route=>{
  if(new URL(route.request().url()).searchParams.get('status')!==status)return route.continue();
  return failed?route.fulfill({status:503,json:{status:503,message:'Synthetic unavailable list'}}):route.fulfill({json:{status:200,payments:[],pagination:{totalItems:0}}});
 });
 await page.goto('/payments/imports');if(status!=='new')await tabByName(page,tab).click();
 await expect(page.getByRole('alert')).toContainText('Payments could not be loaded. Reload the list to try again.');
 await expect(page.getByRole('grid')).toHaveCount(0);await expect(page.getByText(message,{exact:true})).toHaveCount(0);
 expect(audit()).toEqual(before);failed=false;await page.getByRole('alert').filter({hasText:'Payments could not be loaded. Reload the list to try again.'}).getByRole('button',{name:'Retry',exact:true}).click();
 await expect(page.getByText(message,{exact:true})).toBeVisible();
 await expect(page.getByRole('columnheader',{name:'Name on payment',exact:true})).toBeVisible();
 await expect(page.getByRole('columnheader',{name:'Matched client',exact:true})).toBeVisible();
 await expect(page.getByRole('columnheader',{name:'OCR Name',exact:true})).toHaveCount(0);
 expect(audit()).toEqual(before);
});
test('payment imports Upload tab can be reached and opened on a 320 px screen',async({page})=>{
 const before=audit();
 await page.setViewportSize({width:320,height:700});
 await page.route('**/pending-payments/counts/**',route=>route.fulfill({json:{status:200,counts:{newPayments:999,all:999}}}));
 await page.goto('/payments/imports');
 await expect(tabByName(page,'All payments')).toContainText('999');
 const upload=page.getByRole('tab',{name:'Upload',exact:true});
 // Scroll with the on-screen arrow, as a user would, until the whole tab is inside the tab strip.
 const strip=page.getByRole('tablist',{name:'Pending payments tabs'}).locator('..');
 const hidden=async()=>{const tab=await upload.boundingBox(),view=await strip.boundingBox();return tab.x+tab.width-(view.x+view.width);};
 const forward=page.locator('.MuiTabs-scrollButtons').last();
 await expect(forward).toBeVisible();
 for(let step=0;step<4&&await hidden()>1;step++){await forward.click();await page.waitForTimeout(500);}
 await expect.poll(hidden).toBeLessThanOrEqual(1);
 await upload.click();
 await expect(upload).toHaveAttribute('aria-selected','true');
 await expect(page.getByText('Upload payment documents',{exact:true})).toBeVisible();
 expect(audit()).toEqual(before);
});
test('payment imports keep the selected month when an earlier request finishes last',async({page})=>{
 const before=audit();let first=true,releaseOld,signalStarted;
 const started=new Promise(resolve=>{signalStarted=resolve;});
 await page.route('**/pending-payments/list/**',async route=>{
  if(new URL(route.request().url()).searchParams.get('status')!=='processed')return route.continue();
  const old=first;first=false;
  if(old){signalStarted();await new Promise(resolve=>{releaseOld=resolve;});}
  await route.fulfill({json:{status:200,payments:[{payment_id:old?2147483001:2147483002,customer_name:old?'Older payer':'Latest payer',matched_customer_name:'Synthetic client',payment_amount:10}],pagination:{totalItems:1}}});
 });
 await page.goto('/payments/imports');await page.getByRole('tab',{name:'Processed',exact:true}).click();await started;
 await page.getByRole('combobox',{name:'Month',exact:true}).click();await page.getByRole('option').nth(1).click();
 await expect(page.getByText('Latest payer',{exact:true})).toBeVisible();
 const oldResponse=page.waitForResponse(r=>r.url().includes('/pending-payments/list/') && r.url().includes('status=processed'));
 releaseOld();await oldResponse;await page.waitForLoadState('networkidle');
 await expect(page.getByText('Latest payer',{exact:true})).toBeVisible();await expect(page.getByText('Older payer',{exact:true})).toHaveCount(0);
 expect(audit()).toEqual(before);
});
test('payment imports preserve page two while its rows load',async({page})=>{
 const total=DEFAULT_PAGE_SIZE+1;
 const before=audit();let releaseSecond,signalStarted;const started=new Promise(resolve=>{signalStarted=resolve;});
 await page.route('**/pending-payments/list/**',async route=>{
  const params=new URL(route.request().url()).searchParams;if(params.get('status')!=='all')return route.continue();
  const second=params.get('page')==='2';if(second){signalStarted();await new Promise(resolve=>{releaseSecond=resolve;});}
  const payments=second?[{payment_id:2147483101,customer_name:'Second page payer'}]:Array.from({length:DEFAULT_PAGE_SIZE},(_,i)=>({payment_id:2147483001+i,customer_name:'First page payer '+i}));
  await route.fulfill({json:{status:200,payments,pagination:{totalItems:total}}});
 });
 await page.goto('/payments/imports');await tabByName(page,'All payments').click();await expect(page.getByText('First page payer 0',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Go to next page',exact:true}).click();await started;releaseSecond();
 await expect(page.getByText('Second page payer',{exact:true})).toBeVisible();await expect(page.getByText('First page payer 0',{exact:true})).toHaveCount(0);
 await expect(page.getByText(`${total}–${total} of ${total}`,{exact:true})).toBeVisible();expect(audit()).toEqual(before);
});
