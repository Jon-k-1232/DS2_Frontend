import React from 'react';
import {render,screen,fireEvent,waitFor,act,within} from '@testing-library/react';
import {MemoryRouter,Routes,Route} from 'react-router-dom';
import {context} from '../../App';
import ReceivePaymentPage,{allocateOldest} from './ReceivePaymentPage';
import ReceiptsPage from './ReceiptsPage';
import navigation from '../../Routes/navigation.json';
import ReceiptDetailPage from './ReceiptDetailPage';
import {receiptCall} from '../../Services/ApiCalls/ReceiptCalls';
import {entitiesCall} from '../../Services/ApiCalls/BillingEntitiesCalls';
jest.mock('../../App',()=>({context:require('react').createContext({})}));
jest.mock('../../Services/ApiCalls/ReceiptCalls',()=>({receiptCall:jest.fn(),receiptError:e=>e.message}));
jest.mock('../../Components/BillingEntities/EntityPicker',()=>({__esModule:true,default:({onChange,value})=><label>Billing business<select value={value || ''} onChange={e=>onChange(Number(e.target.value))}><option value=''>Choose</option><option value='1'>Tax</option><option value='2'>Advisory</option><option value='3'>Books</option></select></label>}));
// The receipt list is a data grid: jsdom has no layout or canvas.
jest.mock('@mui/x-data-grid',()=>{const actual=jest.requireActual('@mui/x-data-grid');return {...actual,DataGrid:props=><actual.DataGrid {...props} disableVirtualization/>};});
beforeAll(()=>{HTMLCanvasElement.prototype.getContext=()=>({measureText:text=>({width:String(text).length*7})});});
const obligations=[300,450,400].map((n,i)=>({obligation_id:String(i+1),invoice_number:`INV-${i+1}`,obligation_date:'2026-01-01',original_invoice_id:i+1,openCents:n*100}));
const data={customersList:{activeCustomerData:{activeCustomers:[{customer_id:7,display_name:'Client One'},{customer_id:8,display_name:'Client Two'}]}}};
const businesses=[{billing_entity_id:1,name:'Tax',active:true},{billing_entity_id:2,name:'Advisory',active:true},{billing_entity_id:3,name:'Books',active:true},{billing_entity_id:4,name:'Closed',active:false}];
const mount=(child,role='admin',path='/')=>render(<MemoryRouter initialEntries={[path]}><context.Provider value={{loggedInUser:{accountID:9001,userID:90013,accessLevel:role}}}>{child}</context.Provider></MemoryRouter>);
// Required labels carry an asterisk, so these fields are found by role and name; their requiredness is asserted on its own.
const amountBox=()=>screen.getByRole('textbox',{name:/^Amount received/}),referenceBox=()=>screen.getByRole('textbox',{name:/^Check \/ payment reference/}),dateBox=()=>screen.getByLabelText(/^Payment date/);
// Review also waits for the business name.
const ready=async(amount='1000')=>{mount(<ReceivePaymentPage customerData={data}/>);fireEvent.change(screen.getByLabelText('Client'),{target:{value:'7'}});fireEvent.change(screen.getByLabelText('Billing business'),{target:{value:'1'}});await screen.findByLabelText('Apply to INV-1');fireEvent.change(amountBox(),{target:{value:amount}});fireEvent.change(referenceBox(),{target:{value:'CHECK-123'}});await waitFor(()=>expect(screen.getByRole('button',{name:'Review payment'})).toBeEnabled());};
beforeEach(()=>{jest.clearAllMocks();let uuids=0;Object.defineProperty(window,'crypto',{configurable:true,value:{randomUUID:()=>`10000000-0000-4000-8000-${String(++uuids).padStart(12,'0')}`}});entitiesCall.mockResolvedValue({entities:businesses});receiptCall.mockImplementation(async(path,method)=>method==='post'?{receipt:{receipt_id:9},applied:'1000.00',remainingCredit:'0.00'}:{obligations,ledgerFingerprint:'v1',receipts:[],totalCount:0});});
// The 220px default cut off names such as "James F. Kimmel & Associates" beside the client.
test('gives the billing business picker at least 300px in the side-by-side (md and up) layout only',async()=>{
 mount(<ReceivePaymentPage customerData={data}/>);
 const wrapper=screen.getByLabelText('Billing business').closest('label').parentElement;
 const css=Array.from(document.querySelectorAll('style')).map(s=>s.textContent).join('\n');
 const classes=Array.from(wrapper.classList).join('|');
 expect(css).toMatch(new RegExp(`@media \\(min-width:\\s*900px\\)\\s*\\{\\s*\\.(${classes})\\s*\\{[^}]*min-width:\\s*300px`));
 expect(wrapper).not.toHaveStyle({minWidth:'300px'});
 await waitFor(()=>expect(entitiesCall).toHaveBeenCalled());
});
test('allocates integer cents oldest first and leaves excess out of invoice applications',()=>{expect(allocateOldest(obligations,100000)).toEqual({'1':'300.00','2':'450.00','3':'250.00'});expect(allocateOldest(obligations,150000)).toEqual({'1':'300.00','2':'450.00','3':'400.00'});});
test('reviews one check and blocks double click during an outstanding save',async()=>{
 await ready();let resolve;receiptCall.mockImplementation((path,method)=>method==='post'?new Promise(r=>{resolve=r;}):Promise.resolve({obligations,ledgerFingerprint:'v1'}));
 fireEvent.click(screen.getByRole('button',{name:'Review payment'}));fireEvent.click(screen.getByRole('button',{name:'Record payment'}));const saving=screen.getByRole('button',{name:'Record payment'});expect(saving).toHaveAttribute('aria-busy','true');fireEvent.click(saving);expect(receiptCall.mock.calls.filter(c=>c[1]==='post')).toHaveLength(1);
 await act(async()=>resolve({receipt:{receipt_id:9},applied:'1000.00',remainingCredit:'0.00'}));expect(await screen.findByRole('link',{name:'View receipt'})).toHaveAttribute('href','/payments/receipts/9');
 // Focus moves to the saved receipt once the confirmation has closed (the dialog would otherwise return it to its opener).
 await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
 const saved=screen.getByRole('link',{name:'View receipt'}).closest('[role="alert"]');
 expect(saved).toHaveTextContent('Receipt #9 saved');expect(saved).toHaveAttribute('tabindex','-1');expect(saved).toHaveFocus();
});
test('marks the required receipt fields and the Over-applied tile with the absolute amount',async()=>{
 await ready('1000');
 expect(amountBox()).toBeRequired();expect(referenceBox()).toBeRequired();expect(dateBox()).toBeRequired();
 expect(amountBox()).not.toHaveAttribute('aria-invalid','true');
 fireEvent.change(screen.getByLabelText('Apply to INV-1'),{target:{value:'300'}});fireEvent.change(screen.getByLabelText('Apply to INV-2'),{target:{value:'450'}});fireEvent.change(screen.getByLabelText('Apply to INV-3'),{target:{value:'400'}});
 const tile=screen.getByRole('group',{name:'Over-applied'});
 expect(tile).toHaveTextContent('$150.00');expect(tile).not.toHaveTextContent(/-\s*\$|\$\s*-/);
 expect(screen.queryByRole('group',{name:'Remaining credit'})).not.toBeInTheDocument();
 expect(screen.getByRole('button',{name:'Review payment'})).toBeDisabled();
});
test('clearing a required field marks that field whatever the amount holds',async()=>{
 await ready('1000');
 fireEvent.change(amountBox(),{target:{value:''}});
 expect(amountBox()).toHaveAttribute('aria-invalid','true');expect(amountBox()).toHaveAccessibleDescription(/positive amount/i);
 fireEvent.change(amountBox(),{target:{value:'1000'}});
 expect(amountBox()).not.toHaveAttribute('aria-invalid','true');
 fireEvent.change(referenceBox(),{target:{value:''}});
 expect(referenceBox()).toHaveAttribute('aria-invalid','true');expect(referenceBox()).toHaveAccessibleDescription('Enter the check or payment reference.');
});
test('a future date is marked before any amount is entered, and an untouched empty amount is not',()=>{
 mount(<ReceivePaymentPage customerData={data}/>);
 expect(dateBox()).not.toHaveAttribute('aria-invalid','true');expect(amountBox()).not.toHaveAttribute('aria-invalid','true');
 fireEvent.change(dateBox(),{target:{value:'2999-01-01'}});
 expect(dateBox()).toHaveAttribute('aria-invalid','true');expect(dateBox()).toHaveAccessibleDescription('Choose a date that is not in the future.');
 expect(amountBox()).not.toHaveAttribute('aria-invalid','true');
 fireEvent.blur(amountBox());
 expect(amountBox()).toHaveAttribute('aria-invalid','true');
});
test('a lost connection keeps the confirmation open and Record payment retries once with the same key',async()=>{
 await ready();
 const lost=Object.assign(new Error('Network Error'),{isAxiosError:true});
 receiptCall.mockImplementation((path,method)=>method==='post'?Promise.reject(lost):Promise.resolve({obligations,ledgerFingerprint:'v1'}));
 fireEvent.click(screen.getByRole('button',{name:'Review payment'}));fireEvent.click(screen.getByRole('button',{name:'Record payment'}));
 const dialog=await screen.findByRole('dialog',{name:'Confirm received payment'});
 expect(await within(dialog).findByText(/Network Error/)).toBeVisible();
 receiptCall.mockImplementation((path,method)=>method==='post'?Promise.resolve({receipt:{receipt_id:9},applied:'1000.00',remainingCredit:'0.00'}):Promise.resolve({obligations,ledgerFingerprint:'v1'}));
 fireEvent.click(within(dialog).getByRole('button',{name:'Record payment'}));
 expect(await screen.findByRole('link',{name:'View receipt'})).toHaveAttribute('href','/payments/receipts/9');
 const posts=receiptCall.mock.calls.filter(c=>c[1]==='post');
 expect(posts).toHaveLength(2);expect(posts[0][3]).toBe('10000000-0000-4000-8000-000000000001');expect(posts[1][3]).toBe(posts[0][3]);
});
const failFirstPost=async error=>{
 await ready();
 receiptCall.mockImplementation((path,method)=>method==='post'?Promise.reject(error):Promise.resolve({obligations,ledgerFingerprint:'v1'}));
 fireEvent.click(screen.getByRole('button',{name:'Review payment'}));fireEvent.click(screen.getByRole('button',{name:'Record payment'}));
};
const axiosError=(message,status)=>Object.assign(new Error(message),{isAxiosError:true,response:status===undefined?undefined:{status}});
test('a server 503 keeps the confirmation open and Record payment retries with the first key',async()=>{
 await failFirstPost(axiosError('Service Unavailable',503));
 const dialog=await screen.findByRole('dialog',{name:'Confirm received payment'});
 expect(await within(dialog).findByText(/Service Unavailable/)).toBeVisible();
 receiptCall.mockImplementation((path,method)=>method==='post'?Promise.resolve({receipt:{receipt_id:9},applied:'1000.00',remainingCredit:'0.00'}):Promise.resolve({obligations,ledgerFingerprint:'v1'}));
 fireEvent.click(within(dialog).getByRole('button',{name:'Record payment'}));
 await screen.findByRole('link',{name:'View receipt'});
 const posts=receiptCall.mock.calls.filter(c=>c[1]==='post');
 expect(posts).toHaveLength(2);expect(posts[0][3]).toBe('10000000-0000-4000-8000-000000000001');expect(posts[1][3]).toBe(posts[0][3]);
});
test('a refusal closes the confirmation and reopening it shows no retry wording',async()=>{
 await failFirstPost(axiosError('The open invoices changed.',409));
 expect(await screen.findByRole('button',{name:'Refresh open invoices'})).toBeVisible();
 expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Review payment'}));
 const dialog=await screen.findByRole('dialog',{name:'Confirm received payment'});
 expect(within(dialog).queryByText(/Record payment again to retry/i)).not.toBeInTheDocument();
});
test('records a similar receipt after the user supplies a reason and reviews again',async()=>{
 await ready();
 receiptCall.mockRejectedValueOnce(axiosError('Possible duplicate receipt',409));
 fireEvent.click(screen.getByRole('button',{name:'Review payment'}));
 fireEvent.click(screen.getByRole('button',{name:'Record payment'}));
 const reason='Separate checks legitimately share this reference';
 fireEvent.change(await screen.findByLabelText('Reason to record a similar receipt'),{target:{value:reason}});
 fireEvent.click(await screen.findByRole('button',{name:'Review payment'}));
 fireEvent.click(screen.getByRole('button',{name:'Record payment'}));
 expect(await screen.findByRole('link',{name:'View receipt'})).toHaveAttribute('href','/payments/receipts/9');
 expect(receiptCall).toHaveBeenCalledWith('/receipts','post',expect.objectContaining({duplicateReason:reason}),expect.any(String));
});
test('cancelling after a retryable failure warns the payment may already be recorded',async()=>{
 const lost=Object.assign(new Error('Network Error'),{isAxiosError:true});
 await failFirstPost(lost);
 const dialog=await screen.findByRole('dialog',{name:'Confirm received payment'});
 expect(await within(dialog).findByText(/Record payment again to retry; the check will not be recorded twice\./)).toBeVisible();
 fireEvent.click(within(dialog).getByRole('button',{name:'Cancel'}));
 await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
 expect(screen.getByText(/The payment may already have been recorded\. Check Payment receipts before entering it again\./)).toBeVisible();
 expect(screen.getByRole('button',{name:'Refresh open invoices'})).toBeVisible();
});
test('shows the oldest-first allocation and the $350 remainder in the receipt summary',async()=>{
 await ready('1500');
 expect(screen.getByRole('heading',{level:1,name:'Receive payment'})).toBeVisible();
 expect(screen.queryByRole('link',{name:'Receipt history'})).not.toBeInTheDocument();
 expect(navigation.flatMap(({children})=>children)).toContainEqual(expect.objectContaining({title:'Payment receipts',path:'/payments/receipts'}));
 for(const [name,value] of [['Received','$1,500.00'],['Applied','$1,150.00'],['Remaining credit','$350.00']]){
  const tile=screen.getByRole('group',{name});
  expect(tile).toHaveTextContent(value);
  expect(tile).toHaveAccessibleDescription(name==='Remaining credit'?'The amount received minus the amounts entered on invoices, with any positive remainder saved as credit for this client and business.':/oldest/i);
 }
 const allocation=within(screen.getByRole('table',{name:'Invoice allocation'}));
 expect(allocation.getAllByText('Jan 1, 2026')).toHaveLength(3);
 expect(allocation.getByRole('cell',{name:'$300.00'})).toHaveStyle({textAlign:'right'});
});
for(const [amount,message] of [['0','Allocation lines must be positive'],['-1','Allocation lines must be positive'],['300.001','Allocation lines must be positive'],['1001','Applied total exceeds'],['301','allocation exceeds']])test(`prevents an invalid application ${amount}`,async()=>{await ready(amount==='301'?'1500':'1000');fireEvent.change(screen.getByLabelText('Apply to INV-1'),{target:{value:amount}});expect(screen.getByText(new RegExp(message,'i'))).toBeVisible();expect(screen.getByRole('button',{name:'Review payment'})).toBeDisabled();});
test('preserves entered receipt details after stale failure and explicitly refreshes allocations', async () => {
   await ready();
   receiptCall.mockRejectedValueOnce(new Error('The open invoices changed. Refresh and review.'));
   fireEvent.click(screen.getByRole('button', { name: 'Review payment' }));
   fireEvent.click(screen.getByRole('button', { name: 'Record payment' }));
   expect(await screen.findByText(/open invoices changed/)).toBeVisible();
   const refresh = await screen.findByRole('button', { name: 'Refresh open invoices' });
   expect(referenceBox()).toHaveValue('CHECK-123');

   receiptCall.mockResolvedValueOnce({ obligations: [{ ...obligations[0], openCents: 25000 }], ledgerFingerprint: 'v2' });
   fireEvent.click(refresh);
   expect(await screen.findByLabelText('Apply to INV-1')).toHaveValue('250.00');
   expect(amountBox()).toHaveValue('1000');
});
test('requires a reason to deviate from FIFO and discards allocations when changing the client',async()=>{await ready();fireEvent.change(screen.getByLabelText('Apply to INV-1'),{target:{value:''}});expect(screen.getByRole('button',{name:'Review payment'})).toBeDisabled();fireEvent.change(screen.getByLabelText(/^Allocation reason/),{target:{value:'Client identified the later invoice'}});expect(screen.getByRole('button',{name:'Review payment'})).toBeEnabled();fireEvent.change(screen.getByLabelText('Client'),{target:{value:'8'}});expect(screen.queryByLabelText('Apply to INV-1')).not.toBeInTheDocument();await waitFor(()=>expect(receiptCall).toHaveBeenLastCalledWith('/open-obligations?customerId=8&entityId=1'));});
test('lists receipt history with business and a detail link',async()=>{receiptCall.mockResolvedValue({receipts:[{receipt_id:9,display_name:'Client One',billing_entity_name:'Tax',receipt_date:'2026-09-01',amount:1000,reference:'123'}],totalCount:1});mount(<ReceiptsPage/>);expect(await screen.findByRole('link',{name:'Receipt #9'})).toHaveAttribute('href','/payments/receipts/9');expect(screen.getByText('$1,000.00')).toBeVisible();expect(screen.getByText('Sep 1, 2026')).toBeVisible();});
const mountCorrectionControls=async role=>{
  receiptCall.mockImplementation(async path=>path.includes('open-obligations')?{obligations}: {receipt:{receipt_id:9,source_kind:'manual',amount:1000,method:'check',customer_id:7,billing_entity_id:1},applications:[],events:[],ledgerFingerprint:'v'});
  mount(<Routes><Route path='/payments/receipts/:receiptId' element={<ReceiptDetailPage/>}/></Routes>,role,'/payments/receipts/9');
  await screen.findByText('Receipt history');
};
test.each(['admin','Super Admin'])('%s can flag a receipt after entering a reason',async role=>{
 await mountCorrectionControls(role);
 expect(screen.getByRole('button',{name:'Flag complete receipt as bounced'})).toBeDisabled();
 fireEvent.change(screen.getByLabelText('Reason for correction'),{target:{value:'Returned by bank'}});
 expect(screen.getByRole('button',{name:'Flag complete receipt as bounced'})).toBeEnabled();
});
test.each(['manager','employee'])('%s sees the permission notice without receipt correction controls',async role=>{
 await mountCorrectionControls(role);
 expect(screen.getByText(/Only admins can correct applications/)).toBeVisible();
 expect(screen.queryByRole('button',{name:/bounced/})).not.toBeInTheDocument();
});

test('receipt detail hides actions until both reads finish and retains no controls after a load failure',async()=>{
 let finish;receiptCall.mockImplementation(path=>path.includes('open-obligations')?new Promise(resolve=>{finish=resolve;}):Promise.resolve({receipt:{receipt_id:9,source_kind:'manual',amount:1000,method:'check',customer_id:7,billing_entity_id:1},applications:[{application_id:2,obligation_id:1,invoice_number:'INV-ONE',direction:1,amount:'10.00'}],events:[],ledgerFingerprint:'v'}));
 mount(<Routes><Route path='/payments/receipts/:receiptId' element={<ReceiptDetailPage/>}/></Routes>,'admin','/payments/receipts/9');
 await waitFor(()=>expect(finish).toBeDefined());expect(screen.queryByRole('button',{name:'Flag complete receipt as bounced'})).not.toBeInTheDocument();
 await act(async()=>finish({obligations}));expect(await screen.findByRole('cell',{name:'INV-ONE'})).toBeVisible();expect(screen.queryByText(/Obligation #/)).not.toBeInTheDocument();
});


test('carried debt explains the later statement without presenting an internal invoice key as its document number',async()=>{
 receiptCall.mockResolvedValue({obligations:[{...obligations[0],carrying_invoice_id:99999}],ledgerFingerprint:'v1'});await ready('300');
 expect(screen.getByText('Later statement')).toBeVisible();expect(screen.queryByText('Statement #99999')).not.toBeInTheDocument();expect(screen.getByText('INV-1')).toBeVisible();
});

test('receipt detail marks credit from a check flagged as bounced as blocked',async()=>{
 receiptCall.mockImplementation(async path=>path.includes('open-obligations')?{obligations}:{receipt:{receipt_id:9,source_kind:'manual',amount:50,method:'check',customer_id:7,billing_entity_id:1},applications:[],credits:[{credit_id:4,business:'Tax',availableCents:5000,receiptBlocked:true}],events:[{event_id:1,kind:'exception_flagged',reason:'Returned check'}],ledgerFingerprint:'v'});
 mount(<Routes><Route path='/payments/receipts/:receiptId' element={<ReceiptDetailPage/>}/></Routes>,'manager','/payments/receipts/9');
 expect(await screen.findByRole('row',{name:'Tax $50.00 Blocked by receipt exception'})).toBeVisible();
});

test('receipt summary counts active applications and remaining credit across businesses',async()=>{
 const applications=[
  {application_id:1,direction:1,amount:'900.00'},
  {application_id:2,direction:-1,reversal_of:1,amount:'900.00'},
  {application_id:3,direction:1,finalized:true,amount:'1200.12'},
  {application_id:4,direction:1,credit_id:5,amount:'45.67'}
 ];
 receiptCall.mockImplementation(async path=>path.includes('open-obligations')?{obligations}:{
  receipt:{amount:'1500.00',source_kind:'manual',method:'check',reference:'CHK-9',receipt_date:'2026-09-01',customer_id:7,billing_entity_id:1},
  applications,credits:[{credit_id:5,availableCents:12000},{credit_id:6,availableCents:13421,receiptBlocked:true}],
  events:[{event_id:3,kind:'exception_flagged',reason:'Returned check',created_at:'2026-09-02T12:00:00Z'}]
 });
 mount(<Routes><Route path='/payments/receipts/:receiptId' element={<ReceiptDetailPage/>}/></Routes>,'manager','/payments/receipts/9');
 expect(screen.getByRole('heading',{level:1,name:'Receipt #9'})).toBeVisible();
 const summary=within(await screen.findByRole('region',{name:'Receipt summary'}));
 for(const [name,value] of [['Received','$1,500.00'],['Applied','$1,245.79'],['Held credit','$254.21']]){
  expect(summary.getByRole('group',{name})).toHaveTextContent(value);
 }
 expect(summary.getByText('Sep 1, 2026')).toBeVisible();
 expect(within(screen.getByRole('table',{name:'Applications'})).getAllByRole('row')).toHaveLength(5);
 expect(within(screen.getByRole('table',{name:'Receipt history'})).getByRole('row',{name:/Exception flagged Returned check/})).toBeVisible();
});

// The business remembered from earlier work is already chosen when the client is; the client owes only in `owes`.
const lookups=()=>receiptCall.mock.calls.map(c=>c[0]).filter(path=>path.startsWith('/open-obligations'));
const chooseClientAfter=async(entityId,owes,remembered)=>{
 sessionStorage.clear();if(remembered)sessionStorage.setItem('ds2.business.9001.7',remembered);
 entitiesCall.mockResolvedValue({entities:businesses});
 receiptCall.mockImplementation(async path=>({obligations:owes.includes(Number(new URLSearchParams(path.split('?')[1]).get('entityId')))?obligations:[],ledgerFingerprint:'v1'}));
 mount(<ReceivePaymentPage customerData={data}/>);
 fireEvent.change(screen.getByLabelText('Billing business'),{target:{value:String(entityId)}});
 await waitFor(()=>expect(entitiesCall).toHaveBeenCalled());
 fireEvent.change(screen.getByLabelText('Client'),{target:{value:'7'}});
};
test('a client who owes in one other business has that business chosen',async()=>{
 await chooseClientAfter(1,[2]);
 expect(await screen.findByLabelText('Apply to INV-1')).toBeVisible();
 expect(screen.getByLabelText('Billing business')).toHaveValue('2');
 expect(screen.queryByText(/No open invoices/)).not.toBeInTheDocument();
 expect(screen.queryByText(/This client has open invoices/)).not.toBeInTheDocument();
 // Inactive businesses are not asked.
 expect(lookups()).not.toContain('/open-obligations?customerId=7&entityId=4');
});
test('a client who owes in several other businesses keeps the business and is offered each one',async()=>{
 await chooseClientAfter(1,[2,3]);
 expect(await screen.findByText('This client has open invoices in Advisory, Books')).toBeVisible();
 expect(screen.getByLabelText('Billing business')).toHaveValue('1');
 expect(screen.getByText('No open invoices. The payment will remain as credit.')).toBeVisible();
 expect(screen.getByRole('button',{name:'Switch to Advisory'})).toBeEnabled();
 fireEvent.click(screen.getByRole('button',{name:'Switch to Books'}));
 expect(await screen.findByLabelText('Apply to INV-1')).toBeVisible();
 expect(screen.getByLabelText('Billing business')).toHaveValue('3');
 expect(sessionStorage.getItem('ds2.business.9001.7')).toBe('3');
 expect(screen.queryByText(/This client has open invoices/)).not.toBeInTheDocument();
});
test('a business with open invoices is never left, even when the client also owes in another',async()=>{
 await chooseClientAfter(1,[1,2]);
 expect(await screen.findByLabelText('Apply to INV-1')).toBeVisible();
 expect(screen.getByLabelText('Billing business')).toHaveValue('1');
 expect(lookups()).toEqual(['/open-obligations?customerId=7&entityId=1']);
 expect(screen.queryByText(/This client has open invoices/)).not.toBeInTheDocument();
});
test('the client’s own remembered business is chosen when it has open invoices',async()=>{
 await chooseClientAfter(1,[2,3],'3');
 expect(await screen.findByLabelText('Apply to INV-1')).toBeVisible();
 expect(screen.getByLabelText('Billing business')).toHaveValue('3');
 expect(screen.queryByText(/This client has open invoices/)).not.toBeInTheDocument();
});
test('Method offers every payment method; the confirmation names client, business and method with Cancel before Record payment',async()=>{
 entitiesCall.mockResolvedValue({entities:businesses});
 await ready();
 expect(within(screen.getByLabelText('Method')).getAllByRole('option').map(o=>[o.value,o.textContent])).toEqual([['check','Check'],['cash','Cash'],['ach','ACH'],['credit_card','Credit card'],['debit_card','Debit card'],['other','Other']]);
 fireEvent.change(screen.getByLabelText('Method'),{target:{value:'ach'}});
 fireEvent.click(screen.getByRole('button',{name:'Review payment'}));
 const dialog=screen.getByRole('dialog',{name:'Confirm received payment'});
 expect(dialog).toHaveTextContent('Client One · Tax · ACH');
 expect(within(dialog).getAllByRole('button').map(b=>b.textContent)).toEqual(['Cancel','Record payment']);
 fireEvent.click(within(dialog).getByRole('button',{name:'Cancel'}));
 await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
 expect(receiptCall.mock.calls.filter(c=>c[1]==='post')).toHaveLength(0);
 fireEvent.click(screen.getByRole('button',{name:'Review payment'}));
 fireEvent.click(screen.getByRole('button',{name:'Record payment'}));
 await screen.findByRole('link',{name:'View receipt'});
 expect(receiptCall.mock.calls.filter(c=>c[1]==='post')[0][2]).toEqual(expect.objectContaining({method:'ach',customerId:7,entityId:1}));
});

// Each open-invoice read is answered by business; a promise left pending holds that business back.
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
const owing=()=>Promise.resolve({obligations,ledgerFingerprint:'v1'}),none=()=>Promise.resolve({obligations:[],ledgerFingerprint:'v1'});
const serveByBusiness=answer=>receiptCall.mockImplementation((path,method)=>method==='post'?Promise.resolve({receipt:{receipt_id:9},applied:'0.00',remainingCredit:'1000.00'}):answer(Number(new URLSearchParams(path.split('?')[1]).get('entityId'))));
const enterPaymentFor=async client=>{
 sessionStorage.clear();
 mount(<ReceivePaymentPage customerData={data}/>);
 fireEvent.change(screen.getByLabelText('Billing business'),{target:{value:'1'}});
 fireEvent.change(screen.getByLabelText('Client'),{target:{value:client}});
 fireEvent.change(amountBox(),{target:{value:'1000'}});
 fireEvent.change(referenceBox(),{target:{value:'CHECK-123'}});
};
const posts=()=>receiptCall.mock.calls.filter(c=>c[1]==='post');
test('review waits for the other businesses to answer, and a changed business closes an open confirmation',async()=>{
 const first=deferred();let asked=0;
 serveByBusiness(id=>id!==2?none():asked++?owing():first.promise);
 await enterPaymentFor('7');
 expect(await screen.findByRole('status',{name:'Checking the client’s other businesses for open invoices'})).toBeVisible();
 await waitFor(()=>expect(asked).toBe(1));
 expect(screen.getByRole('button',{name:'Review payment'})).toBeDisabled();
 expect(screen.queryByText(/No open invoices/)).not.toBeInTheDocument();
 await act(async()=>first.resolve({obligations,ledgerFingerprint:'v1'}));
 expect(await screen.findByLabelText('Apply to INV-1')).toBeVisible();
 expect(screen.getByLabelText('Billing business')).toHaveValue('2');
 await waitFor(()=>expect(screen.getByRole('button',{name:'Review payment'})).toBeEnabled());
 fireEvent.click(screen.getByRole('button',{name:'Review payment'}));
 expect(screen.getByRole('dialog',{name:'Confirm received payment'})).toHaveTextContent('Client One · Advisory · Check');
 fireEvent.change(screen.getByLabelText('Billing business'),{target:{value:'3'}});
 await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
 expect(await screen.findByText('This client has open invoices in Advisory')).toBeVisible();
 expect(posts()).toHaveLength(0);
});
test('a failed check of another business moves nothing and holds review until a complete check',async()=>{
 let fail=true;
 serveByBusiness(id=>id===2?owing():id===3 && fail?Promise.reject(new Error('Network down')):none());
 await enterPaymentFor('7');
 expect(await screen.findByText('Open invoices could not be checked in Books. Check again before recording this payment.')).toBeVisible();
 expect(screen.getByLabelText('Billing business')).toHaveValue('1');
 expect(screen.getByText('This client has open invoices in Advisory')).toBeVisible();
 expect(screen.getByRole('button',{name:'Review payment'})).toBeDisabled();
 fail=false;
 fireEvent.click(screen.getByRole('button',{name:'Retry'}));
 expect(await screen.findByLabelText('Apply to INV-1')).toBeVisible();
 expect(screen.getByLabelText('Billing business')).toHaveValue('2');
});
test('a failed business list holds review, and the check runs once the list loads',async()=>{
 entitiesCall.mockRejectedValueOnce(new Error('Businesses unavailable'));
 serveByBusiness(id=>id===2?owing():none());
 await enterPaymentFor('7');
 expect(await screen.findByText(/The businesses could not be loaded/)).toHaveTextContent('Businesses unavailable');
 expect(await screen.findByText('No open invoices. The payment will remain as credit.')).toBeVisible();
 expect(lookups()).toEqual(['/open-obligations?customerId=7&entityId=1']);
 expect(screen.getByRole('button',{name:'Review payment'})).toBeDisabled();
 fireEvent.click(screen.getByRole('button',{name:'Retry'}));
 expect(await screen.findByLabelText('Apply to INV-1')).toBeVisible();
 expect(screen.getByLabelText('Billing business')).toHaveValue('2');
});
test('clearing and choosing the client again starts a new check; the earlier answer is discarded',async()=>{
 const first=deferred();let asked=0;
 serveByBusiness(id=>id!==2?none():asked++?none():first.promise);
 await enterPaymentFor('7');
 await waitFor(()=>expect(asked).toBe(1));
 fireEvent.change(screen.getByLabelText('Client'),{target:{value:''}});
 fireEvent.change(screen.getByLabelText('Client'),{target:{value:'7'}});
 expect(await screen.findByText('No open invoices. The payment will remain as credit.')).toBeVisible();
 expect(asked).toBe(2);
 await act(async()=>first.resolve({obligations,ledgerFingerprint:'v1'}));
 expect(screen.getByLabelText('Billing business')).toHaveValue('1');
 expect(screen.queryByText(/This client has open invoices/)).not.toBeInTheDocument();
 expect(screen.getByRole('button',{name:'Review payment'})).toBeEnabled();
});
