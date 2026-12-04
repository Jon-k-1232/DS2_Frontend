import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { context } from '../../App';
import RecurringPlansPage from './RecurringPlansPage';
import RecurringCharges from './RecurringCharges';
import { recurringCall } from '../../Services/ApiCalls/RecurringCalls';
import { hasRecurringCoverage } from '../Transactions/TransactionForms/AddTransaction/FormSubComponents/SharedTransactionsFunctions';
jest.mock('../../App',()=>({context:require('react').createContext({})}));
// The columns the plan list hands its grid, for checking the headers the real grid would show.
let mockGridColumns=[];
jest.mock('../../Components/DataGrids/PaginationGrid',()=>props=>(mockGridColumns=props.tableData.columns)&&<div role='grid'>{props.tableData.rows.map(r=><div key={r.recurring_customer_id}>{props.tableData.columns.filter(c => c.renderCell || c.valueFormatter).map(c => <span key={c.field}>{c.renderCell ? c.renderCell({ row: r, value: r[c.field], tabIndex: 0 }) : c.valueFormatter({ value: r[c.field] })}</span>)}</div>)}</div>);
const clients={customersList:{activeCustomerData:{activeCustomers:[{customer_id:7,display_name:'Test Client'},{customer_id:8,display_name:'Second Client'}]}}};
const row={occurrence_id:9,plan_id:1,period_start:'2026-01-01',period_end:'2026-01-31',due_date:'2026-01-01',state:'generated',snapshot_amount:'125.00',snapshot_description:'Monthly service',amount:'125.00',version:1,billing_entity_id:900101};
const plan={recurring_customer_id:1,customer_id:7,billing_entity_id:900101,description:'Monthly service',business:'Fixture Tax',display_name:'Test Client',subscription_frequency:'monthly',bill_on_date:1,recurring_bill_amount:'125.00',start_date:'2026-01-01',end_date:null,is_recurring_customer_active:true,version:1,review_status:'ready',occurrences:[row],pending:[],excludedPeriods:[],remaining:0};
const mount=(path='/billing/recurring')=>render(<MemoryRouter initialEntries={[path]}><context.Provider value={{loggedInUser:{accountID:9001,accessLevel:'admin'}}}><Routes><Route path='/billing/recurring' element={<RecurringPlansPage customerData={clients}/>} /><Route path='/billing/recurring/:planId' element={<RecurringPlansPage customerData={clients}/>} /></Routes></context.Provider></MemoryRouter>);
const change=(label,value)=>fireEvent.change(screen.getByLabelText(label),{target:{value}});
beforeEach(()=>{jest.clearAllMocks();recurringCall.mockImplementation((p,m='get',body)=>Promise.resolve(m==='get'?(p==='/plans'?{plans:[plan]}:{plan}):{plan:{...plan,...(body?.amount?{recurring_bill_amount:body.amount}:{})},message:'Saved',generated:1,remaining:0}));});
test('counts and clears the local list filters within the selected business', async () => {
 mount();
 await screen.findByRole('link', { name: 'Test Client' });
 const filters = screen.getByRole('group', { name: 'Filters' });
 const grid = screen.getByRole('grid');
 expect(filters.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
 const search = within(filters).getByRole('textbox', { name: 'Find recurring plan' });
 const clear = within(filters).getByRole('button', { name: 'Clear filters' });
 change('Billing business', '900101');
 expect(clear).toBeDisabled();
 fireEvent.change(search, { target: { value: 'missing' } });
 expect(within(filters).getByText('1 active')).toBeVisible();
 expect(within(grid).queryByRole('link', { name: 'Test Client' })).not.toBeInTheDocument();
 change('Plan status', 'inactive');
 change('Client filter', '8');
 expect(within(filters).getByText('3 active')).toBeVisible();
 fireEvent.click(clear);
 expect(clear).toBeDisabled();
 expect(search).toHaveValue('');
 expect(screen.getByLabelText('Plan status')).toHaveValue('all');
 expect(screen.getByLabelText('Client filter')).toHaveValue('');
 expect(screen.getByLabelText('Billing business')).toHaveValue('900101');
 expect(within(grid).getByRole('link', { name: 'Test Client' })).toBeVisible();
 expect(recurringCall.mock.calls).toEqual([['/plans']]);
 expect(clients.customersList.activeCustomerData.activeCustomers).toHaveLength(2);
});
test('plan status and frequency choices read in words while their stored values stay as they were',async()=>{
 mount();await screen.findByRole('link',{name:'Test Client'});
 const status=within(screen.getByLabelText('Plan status'));
 expect(status.getAllByRole('option').map(o=>o.textContent)).toEqual(['All statuses','Active','Inactive']);
 expect(status.getAllByRole('option').map(o=>o.value)).toEqual(['all','active','inactive']);
 cleanup();
 mount('/billing/recurring/new');await screen.findByRole('button',{name:'Save plan'});
 const frequency=within(screen.getByLabelText('Frequency'));
 expect(frequency.getAllByRole('option').map(o=>o.textContent)).toEqual(['Monthly','Quarterly','Semiannual','Annual']);
 expect(frequency.getAllByRole('option').map(o=>o.value)).toEqual(['monthly','quarterly','semiannual','annual']);
});
test('the issuing business column is headed Billing business, apart from the client', async () => {
 mount();
 await screen.findByRole('link', { name: 'Test Client' });
 const header = field => mockGridColumns.find(c => c.field === field)?.headerName;
 // billing_entity_id 900101 is Fixture Tax, our business that bills the plan; Test Client is the client billed.
 expect(header('business')).toBe('Billing business');
 expect(plan.business).toBe('Fixture Tax');
 expect(header('display_name')).toBe('Client');
 expect(mockGridColumns.map(c => c.headerName)).not.toContain('Business');
});
test('the client opens statements and Open still opens the plan', async () => {
 mount();
 expect(await screen.findByRole('link', { name: 'Test Client' })).toHaveAttribute('href', '/clients/7/statements');
 expect(screen.getByRole('link', { name: 'Open' })).toHaveAttribute('href', '/billing/recurring/1');
});
test('a failed plan list shows no empty results, and Retry restores the plans and charges',async()=>{recurringCall.mockRejectedValueOnce(new Error('Plans unavailable'));mount();expect(await screen.findByRole('alert')).toHaveTextContent('Plans unavailable');expect(screen.queryByText(/No recurring charges prepared/)).not.toBeInTheDocument();expect(screen.queryByText('Recurring charges')).not.toBeInTheDocument();fireEvent.click(screen.getByRole('button',{name:'Retry'}));expect(await screen.findByRole('link',{name:'Test Client'})).toBeVisible();expect(screen.getByRole('table',{name:'Recurring charges ready for billing'})).toBeVisible();expect(screen.queryByRole('button',{name:'Retry'})).not.toBeInTheDocument();});
test('new plan validates mistakes locally and preserves input after failure',async()=>{mount('/billing/recurring/new');await screen.findByRole('button',{name:'Save plan'});fireEvent.click(screen.getByRole('button',{name:'Save plan'}));expect(await screen.findByText(/Choose a client and business/)).toBeVisible();change(/Client/,'7');change(/Services description/,'Recurring consultation');change(/Recurring fee/,'-1');change(/Reason for plan change/,'Client agreed');fireEvent.click(screen.getByRole('button',{name:'Save plan'}));expect(recurringCall).not.toHaveBeenCalled();change(/Recurring fee/,'125');change(/Start date/,'2026-01-01');change(/End date/,'2025-12-31');fireEvent.click(screen.getByRole('button',{name:'Save plan'}));expect(recurringCall).not.toHaveBeenCalled();change(/End date/,'');recurringCall.mockRejectedValueOnce(new Error('Database unavailable'));fireEvent.click(screen.getByRole('button',{name:'Save plan'}));expect(await screen.findByText('Database unavailable')).toBeVisible();expect(screen.getByLabelText(/Recurring fee/)).toHaveValue('125');});
test('saving twice in flight makes one versioned plan request and retains reason on stale failure',async()=>{mount('/billing/recurring/1');await screen.findByDisplayValue('125.00');change(/Reason for plan change/,'New rate');change(/Recurring fee/,'200');let reject;recurringCall.mockImplementationOnce(()=>new Promise((resolve,r)=>{reject=r;}));const button=screen.getByRole('button',{name:'Save plan'});fireEvent.click(button);fireEvent.click(button);expect(recurringCall.mock.calls.filter(x=>x[1]==='patch')).toHaveLength(1);expect(recurringCall.mock.calls.find(x=>x[1]==='patch')[2]).toMatchObject({expectedVersion:1,amount:'200',reason:'New rate'});await act(async()=>reject(new Error('This plan changed. Reload before saving.')));expect(await screen.findByText(/This plan changed/)).toBeVisible();expect(screen.getByLabelText(/Reason for plan change/)).toHaveValue('New rate');});
test('deep-link not found does not render an editable plan',async()=>{recurringCall.mockRejectedValueOnce(new Error('Recurring plan not found.'));mount('/billing/recurring/999');expect(await screen.findByText('Recurring plan not found.')).toBeVisible();expect(screen.queryByRole('button',{name:'Save plan'})).not.toBeInTheDocument();});
test('deactivating explicitly sends false and explains pending charges',async()=>{mount('/billing/recurring/1');await screen.findByDisplayValue('125.00');fireEvent.click(screen.getByLabelText('Active plan'));change(/Reason for plan change/,'Client paused');fireEvent.click(screen.getByRole('button',{name:'Save plan'}));await waitFor(()=>expect(recurringCall).toHaveBeenCalledWith('/plans/1','patch',expect.objectContaining({active:false}),expect.any(String)));expect(screen.getByText(/Already prepared charges remain/)).toBeVisible();});
test('editing a recurring charge requires positive cents and a reason, then reloads once',async()=>{const reload=jest.fn();render(<RecurringCharges plans={[plan]} onChanged={reload}/>);fireEvent.click(screen.getByRole('button',{name:'Edit recurring charge 9'}));fireEvent.click(screen.getByRole('button',{name:'Save recurring change'}));expect(await screen.findByText('A reason is required.')).toBeVisible();change(/Reason/,'Agreed discount');change('Charge amount','0');fireEvent.click(screen.getByRole('button',{name:'Save recurring change'}));expect(await screen.findByText(/Enter a positive amount/)).toBeVisible();change('Charge amount','100');fireEvent.click(screen.getByRole('button',{name:'Save recurring change'}));await waitFor(()=>expect(reload).toHaveBeenCalledTimes(1));expect(recurringCall).toHaveBeenCalledWith('/occurrences/9','patch',expect.objectContaining({amount:'100',expectedVersion:1,reason:'Agreed discount'}),expect.any(String));});
test('skip leaves a reasoned tombstone and finalized rows expose no action',async()=>{const reload=jest.fn();render(<RecurringCharges plans={[{...plan,occurrences:[row,{...row,occurrence_id:10,state:'issued'}]}]} onChanged={reload}/>);expect(screen.queryByRole('button',{name:'Edit recurring charge 10'})).not.toBeInTheDocument();expect(screen.getByText('Finalized — locked')).toBeVisible();fireEvent.click(screen.getByRole('button',{name:'Skip recurring charge 9'}));change(/Reason/,'Already billed');fireEvent.click(screen.getByRole('button',{name:'Save recurring change'}));await waitFor(()=>expect(recurringCall).toHaveBeenCalledWith('/occurrences/9/skip','post',expect.objectContaining({reason:'Already billed'}),expect.any(String)));});
test('catch-up shows outstanding periods and explicit review of earlier cutover periods',async()=>{render(<RecurringCharges plans={[{...plan,remaining:1,catchUpRequired:true,pending:[{periodStart:'2026-02-01',dueDate:'2026-02-01'}],excludedPeriods:[{periodStart:'2025-12-01',dueDate:'2025-12-01'}]}]} onChanged={jest.fn()}/>);expect(screen.getByText(/earlier periods excluded at cutover/)).toBeVisible();fireEvent.click(screen.getByRole('button',{name:'Review catch-up'}));change('Period action','skip');change(/Reason/,'Manually billed already');fireEvent.click(screen.getByRole('button',{name:'Save recurring change'}));await waitFor(()=>expect(recurringCall).toHaveBeenCalledWith('/1/catch-up','post',expect.objectContaining({action:'skip',periods:['2026-02-01']}),expect.any(String)));});
test('charge failure retains the edited amount and reason for a retry',async()=>{recurringCall.mockRejectedValueOnce(new Error('Charge changed. Refresh.'));render(<RecurringCharges plans={[plan]} onChanged={jest.fn()}/>);fireEvent.click(screen.getByRole('button',{name:'Edit recurring charge 9'}));change('Charge amount','110');change(/Reason/,'Reduced scope');fireEvent.click(screen.getByRole('button',{name:'Save recurring change'}));expect(await screen.findByText('Charge changed. Refresh.')).toBeVisible();expect(screen.getByLabelText('Charge amount')).toHaveValue('110');});
test('coverage comes from the selected business and service dates, not the customer global flag',()=>{const data={recurringCustomersList:{activeRecurringCustomersData:{activeRecurringCustomers:[plan]}}},selection={selectedCustomer:{customer_id:7,is_recurring:true},entityId:900101,selectedDate:'2026-02-01'};expect(hasRecurringCoverage(data,selection)).toBe(true);expect(hasRecurringCoverage(data,{...selection,entityId:900102})).toBe(false);expect(hasRecurringCoverage(data,{...selection,selectedDate:'2025-12-01'})).toBe(false);expect(hasRecurringCoverage({},selection)).toBe(false);});

const listing = plans => recurringCall.mockImplementation(() => Promise.resolve({ plans }));
const tile = name => screen.getByRole('group', { name });

test('the list has its title and New action, without a link back to itself', async () => {
 mount();
 await screen.findByRole('link', { name: 'Test Client' });
 expect(screen.getByRole('heading', { level: 1, name: 'Recurring plans' })).toBeVisible();
 expect(screen.getByRole('link', { name: 'Add recurring plan' })).toHaveAttribute('href', '/billing/recurring/new');
 expect(screen.queryByRole('link', { name: 'All recurring plans' })).not.toBeInTheDocument();
});

test('a single plan keeps the link back to the list and shows no list totals', async () => {
 mount('/billing/recurring/1');
 await screen.findByDisplayValue('125.00');
 expect(screen.getByRole('link', { name: 'All recurring plans' })).toHaveAttribute('href', '/billing/recurring');
 expect(screen.queryByRole('group', { name: 'Active plans' })).not.toBeInTheDocument();
});

test('the tiles total the loaded plans whatever the filters show, and fees are formatted', async () => {
 listing([
  { ...plan, catchUpRequired: false },
  { ...plan, recurring_customer_id: 2, recurring_bill_amount: '1100.5', catchUpRequired: true, occurrences: [] },
  { ...plan, recurring_customer_id: 3, recurring_bill_amount: '999', is_recurring_customer_active: false, catchUpRequired: false, occurrences: [] }
 ]);
 mount();
 expect(await screen.findByText('$1,100.50')).toBeVisible();
 const expectTotals = () => {
  expect(within(tile('Active plans')).getByText('2')).toBeVisible();
  // The inactive plan's fee is included.
  expect(within(tile('Scheduled fees')).getByText('$2,224.50')).toBeVisible();
  expect(within(tile('Plans with catch-up')).getByText('1')).toBeVisible();
 };
 expectTotals();
 change('Find recurring plan', 'missing');
 expectTotals();
});

test('the catch-up tile is left out when the plans do not report catch-up, and an unreadable fee is a dash', async () => {
 listing([{ ...plan, recurring_bill_amount: null }]);
 mount();
 await screen.findByRole('link', { name: 'Test Client' });
 expect(within(tile('Scheduled fees')).getByText('—')).toBeVisible();
 expect(screen.queryByRole('group', { name: 'Plans with catch-up' })).not.toBeInTheDocument();
});

test('a prepared charge shows its fee as money', () => {
 render(<RecurringCharges plans={[{ ...plan, occurrences: [{ ...row, amount: '1500' }] }]} onChanged={jest.fn()} />);
 expect(screen.getByRole('cell', { name: '$1,500.00' })).toBeVisible();
});

test('the embedded customer form offers all supported recurring frequencies',()=>{
 const Form=require('../Customer/CustomerForms/AddCustomer/FormSubComponents/RecurringCustomerForm').default;
 render(<context.Provider value={{loggedInUser:{accountID:9001}}}><Form selectedItems={{entityId:900101,recurringAmount:100,billingCycle:'1',subscriptionFrequency:null}} setSelectedItems={jest.fn()}/></context.Provider>);
 fireEvent.mouseDown(screen.getByRole('combobox',{name:'Subscription frequency'}));
 expect(within(screen.getByRole('listbox')).getAllByRole('option').map(x=>x.textContent)).toEqual(['Monthly','Quarterly','Semiannual','Annual']);
});
