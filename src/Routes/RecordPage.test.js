import {render,screen,fireEvent,act,waitFor,within} from '@testing-library/react';
import {MemoryRouter,Routes,Route,Link,useLocation} from 'react-router-dom';
import axios from 'axios';
import {context} from '../App';
import RecordPage from './RecordPage';
import { getPostLoginRoute } from '../utils/navigation';
jest.mock('axios',()=>({get:jest.fn()}));
jest.mock('../App',()=>({context:require('react').createContext({})}));
jest.mock('../Pages/Transactions/TransactionForms/EditTransaction/EditTransaction',()=>props=><div data-testid='editor'>EditTransaction:{JSON.stringify(props)}</div>);
jest.mock('../Pages/Transactions/TransactionForms/DeleteTransaction/DeletePayment',()=>props=><div data-testid='editor'>DeletePayment:{JSON.stringify(props)}</div>);
jest.mock('../Pages/Transactions/TransactionForms/ReversePayment/ReversePayment',()=>props=><div data-testid='editor'>ReversePayment:{JSON.stringify(props)}</div>);
jest.mock('../Pages/Transactions/TransactionForms/DeleteTransaction/DeleteRetainer',()=>props=><div data-testid='editor'>DeleteRetainer:{JSON.stringify(props)}</div>);
jest.mock('../Pages/Transactions/TransactionForms/DeleteTransaction/DeleteWriteOff',()=>props=><div data-testid='editor'>DeleteWriteOff:{JSON.stringify(props)}</div>);
jest.mock('../Pages/Jobs/JobForms/EditJob/EditJob',()=>props=><div data-testid='editor'>EditJob:{JSON.stringify(props)}</div>);
jest.mock('../Pages/Jobs/JobForms/DeleteJob/DeleteJob',()=>props=><div data-testid='editor'>DeleteJob:{JSON.stringify(props)}</div>);
jest.mock('../Pages/Jobs/JobForms/EditJob/EditJobTypes',()=>props=><div data-testid='editor'>EditJobTypes:{JSON.stringify(props)}</div>);
jest.mock('../Pages/Jobs/JobForms/DeleteJob/DeleteJobTypes',()=>props=><div data-testid='editor'>DeleteJobTypes:{JSON.stringify(props)}</div>);
jest.mock('../Pages/Jobs/JobForms/EditJob/EditJobCategory',()=>props=><div data-testid='editor'>EditJobCategory:{JSON.stringify(props)}</div>);
jest.mock('../Pages/Jobs/JobForms/DeleteJob/DeleteJobCategory',()=>props=><div data-testid='editor'>DeleteJobCategory:{JSON.stringify(props)}</div>);
jest.mock('../Pages/WorkDescriptions/WorkDescriptionForms/EditWorkDescription/EditWorkDescription',()=>props=><div data-testid='editor'>EditWorkDescription:{JSON.stringify(props)}</div>);
jest.mock('../Pages/WorkDescriptions/WorkDescriptionForms/DeleteWorkDescription/DeleteWorkDescription',()=>props=><div data-testid='editor'>DeleteWorkDescription:{JSON.stringify(props)}</div>);
jest.mock('../Pages/Account/AccountForms/EditAccount/EditUser',()=>props=><div data-testid='editor'>EditUser:{JSON.stringify(props)}</div>);
jest.mock('../Pages/Account/AccountForms/DeleteUser/DeleteUser',()=>props=><div data-testid='editor'>DeleteUser:{JSON.stringify(props)}</div>);
function Location(){return <div data-testid='location'>{useLocation().pathname}</div>;}
const configs=[
 ['transaction','/work/entries/3/7/edit','/work/entries/:customerId/:recordId/:action',{activeTransactionsData:{transactionData:[{transaction_id:7,customer_id:3}]}}],
 ['payment','/payments/receipts/legacy/7/delete','/payments/receipts/legacy/:recordId/:action',{activePaymentData:{activePayments:[{payment_id:7,customer_id:3}]}}],
 ['retainer','/payments/retainers/7/delete','/payments/retainers/:recordId/:action',{activeRetainerData:{activeRetainer:[{retainer_id:7}]}}],
 ['writeoff','/receivables/write-offs/7/delete','/receivables/write-offs/:recordId/:action',{activeWriteOffsData:{activeWriteOffs:[{writeoff_id:7}]}}],
 ['job','/work/jobs/7/edit','/work/jobs/:recordId/:action',{activeJobData:{activeJobs:[{customer_job_id:7}]}}],
 ['jobType','/settings/job-types/7/edit','/settings/job-types/:recordId/:action',{activeJobData:{activeJobs:[{job_type_id:7}]}}],
 ['jobCategory','/settings/job-categories/7/edit','/settings/job-categories/:recordId/:action',{activeJobCategoriesData:{activeJobCategory:[{customer_job_category_id:7}]}}],
 ['workDescription','/settings/work-descriptions/7/edit','/settings/work-descriptions/:recordId/:action',{activeWorkDescriptionData:{workDescriptionData:[{general_work_description_id:7}]}}],
 ['user','/settings/users/7/edit','/settings/users/:recordId/:action',{activeUserData:{activeUser:{user_id:7}}}]
];
function mount(c,role='SUPER ADMIN',path=c[1]){return render(<MemoryRouter initialEntries={[{pathname:path,state:{rowData:{customer_job_id:88}}}]}><context.Provider value={{loggedInUser:{accountID:9001,userID:90013,accessLevel:role}}}><Link to={c[1].replace('/7/','/8/')}>Next record</Link><Location/><Routes><Route path={c[2]} element={<RecordPage kind={c[0]} customerData={{}} setCustomerData={jest.fn()}/>}/><Route path='/payments/receipts/:receiptId' element={<div>Receipt detail</div>}/></Routes></context.Provider></MemoryRouter>);}
beforeEach(()=>jest.clearAllMocks());
afterEach(() => jest.restoreAllMocks());
test('a linked write-off opens its populated admin editor without cached invoice lists', async () => {
   const DeleteJob = jest.requireActual('../Pages/Jobs/JobForms/DeleteJob/DeleteJob').default;
   jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) });
   const customerData = {
      teamMembersList: { activeUserData: { activeUsers: [] } },
      customersList: { activeCustomerData: { activeCustomers: [] } },
      jobTypesList: { activeJobTypesData: { jobTypesData: [] } }
   };
   const jobData = { customer_job_id: 9, dependencies: { writeoffs: [{ writeoff_id: 7, writeoff_reason: 'Courtesy' }] } };
   const row = { writeoff_id: 7, writeoff_reason: 'Courtesy', writeoff_date: '2026-08-01',
      writeoff_amount: 5, customer_invoice_id: 19, billing_entity_id: 900101 };
   axios.get.mockResolvedValueOnce({ data: { activeWriteOffsData: { activeWriteOffs: [row] } } });
   render(<MemoryRouter initialEntries={['/work/jobs/9/delete']}>
      <context.Provider value={{ loggedInUser: { accountID: 1, userID: 2, accessLevel: 'admin' } }}>
         <Location />
         <Routes>
            <Route path='/work/jobs/:recordId/delete' element={<DeleteJob customerData={customerData} jobData={jobData} />} />
            <Route path='/receivables/write-offs/:recordId/:action' element={<RecordPage kind='writeoff' customerData={customerData} />} />
         </Routes>
      </context.Provider>
   </MemoryRouter>);
   fireEvent.click(await screen.findByRole('cell', { name: 'Courtesy' }));
   expect(screen.getByTestId('location')).toHaveTextContent('/receivables/write-offs/7/edit');
   expect(await screen.findByDisplayValue('Courtesy')).toBeVisible();
   expect(await screen.findByDisplayValue('#19')).toHaveAccessibleName('Select prior invoice');
});
test.each(configs)('%s editor loads the URL record without browser state',async(...c)=>{
 axios.get.mockResolvedValue({data:{status:200,...c[3]}});mount(c);
 expect(screen.getByRole('status')).toHaveAccessibleName('Loading record');
 expect(await screen.findByTestId('editor')).toHaveTextContent(':7');expect(screen.getByTestId('editor')).not.toHaveTextContent(':88');
});
const headings=['Work entry','Payment','Retainer','Write-off','Job','Job type','Job category','Work description','User'];
test.each(configs.map((c,i)=>[headings[i],c]))('the %s page is headed by its label and record ID, above the tabs',async(label,c)=>{
 axios.get.mockResolvedValue({data:{status:200,...c[3]}});mount(c);
 const name=`${label} #7`;
 expect(screen.getByRole('heading',{level:1,name})).toBeVisible();
 await screen.findByTestId('editor');
 const heading=screen.getByRole('heading',{level:1,name});
 // eslint-disable-next-line no-bitwise
 expect(heading.compareDocumentPosition(screen.getByRole('tablist'))&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
test.each(configs)('%s editor refuses a missing or foreign record without rendering a write form',async(...c)=>{
 axios.get.mockResolvedValue({data:{status:404,message:'Record not found.'}});mount(c);expect(await screen.findByRole('alert')).toHaveTextContent('Record not found.');expect(screen.queryByTestId('editor')).not.toBeInTheDocument();
});
test.each([
 [{sent_locked:true,locked_invoice_number:'INV-7'},'Sent — locked · INV-7',['Open invoice history']],
 [{recurring_plan_id:21},'This charge belongs to a recurring period',[]]
])('a locked work entry at its edit URL shows its details with the notice %s',async(lock,notice,buttons)=>{
 const row={transaction_id:7,customer_id:3,total_transaction:75,...lock};
 axios.get.mockResolvedValueOnce({data:{activeTransactionsData:{transactionData:[row]}}})
  .mockResolvedValueOnce({data:{customers:[{customer_id:3,display_name:'Ledger client'}]}});
 mount(configs[0]);
 const details=within(await screen.findByRole('region',{name:'Work entry details'}));
 expect(screen.getByRole('heading',{level:1,name:'Work entry #7'})).toBeVisible();
 expect(screen.getByRole('alert')).toHaveTextContent(notice);
 expect(details.getAllByRole('definition')).toHaveLength(11);
 await waitFor(()=>expect(details.getByRole('definition',{name:'Client name'})).toHaveTextContent('Ledger client'));
 expect(details.getByRole('definition',{name:'Entry total'})).toHaveTextContent(/^\$75\.00$/);
 expect(screen.queryAllByRole('button').map(button=>button.textContent)).toEqual(buttons);
 for(const role of ['textbox','combobox','checkbox','tab'])expect(screen.queryByRole(role)).not.toBeInTheDocument();
});
// The write-off edit form is not mocked here, so its own lock notice stands in for the editor.
test.each([
 ['payment',configs[1],'view','DeletePayment',['View payment']],
 ['payment',configs[1],'delete','DeletePayment',['View payment']],
 ['payment',configs[1],'reverse','ReversePayment',['View payment']],
 ['retainer',configs[2],'view','DeleteRetainer',['View retainer']],
 ['retainer',configs[2],'delete','DeleteRetainer',['View retainer']],
 ['write-off',configs[3],'edit',null,[]],
 ['write-off',configs[3],'delete','DeleteWriteOff',[]]
])('sent %s record, case %#, offers no tab that changes it',async(_,c,action,form,tabs)=>{
 const data=JSON.parse(JSON.stringify(c[3]));
 Object.assign(Object.values(Object.values(data)[0])[0][0],{sent_locked:true,locked_invoice_number:'INV-7'});
 axios.get.mockResolvedValue({data:{status:200,...data}});mount(c,'SUPER ADMIN',c[1].replace('/delete','/'+action));
 if(form)expect(await screen.findByTestId('editor')).toHaveTextContent(`${form}:`);
 else expect(await screen.findByRole('alert')).toHaveTextContent('Sent — locked · INV-7');
 expect(screen.queryAllByRole('tab').map(tab=>tab.textContent)).toEqual(tabs);
 expect(screen.getByRole('heading',{level:1})).toHaveTextContent('#7');
});
test.each([
 [configs[1],['View payment','Delete payment','Reverse payment (NSF)']],
 [configs[2],['View retainer','Delete retainer']],
 [configs[3],['Edit write-off','Delete write-off']]
])('an unsent record keeps its tabs (%#)',async(c,tabs)=>{
 axios.get.mockResolvedValue({data:{status:200,...c[3]}});mount(c);await screen.findByTestId('editor');
 expect(screen.getAllByRole('tab').map(tab=>tab.textContent)).toEqual(tabs);
});
test.each(configs)('%s editor can retry a failed request at the same URL',async(...c)=>{
 axios.get.mockRejectedValueOnce({response:{data:{message:'Unavailable'}}}).mockResolvedValue({data:{status:200,...c[3]}});mount(c);
 expect(await screen.findByRole('alert')).toHaveTextContent('Unavailable');fireEvent.click(screen.getByRole('button',{name:'Try again'}));await screen.findByTestId('editor');expect(screen.getByTestId('location')).toHaveTextContent(c[1]);
});
test('invalid ID performs no request and offers list recovery',()=>{
 const c=configs[4];mount(c,'admin',c[1].replace('/7/','/NaN/'));expect(screen.getByRole('alert')).toHaveTextContent('does not identify a record');expect(axios.get).not.toHaveBeenCalled();
});
test.each(['manager','employee'])('%s cannot open adjustment controls',role=>{
 mount(configs[3],role);expect(screen.getByRole('alert')).toHaveTextContent('Only admins and super admins can open write-off records.');expect(screen.getByRole('link',{name:'Back to home'})).toHaveAttribute('href',role==='manager'?'/clients':'/time-tracking/upload');expect(axios.get).not.toHaveBeenCalled();expect(screen.queryByTestId('editor')).not.toBeInTheDocument();
});
test('receipt-backed legacy payment resolves to its protected receipt',async()=>{
 axios.get.mockResolvedValue({data:{status:200,activePaymentData:{activePayments:[{payment_id:7,customer_id:3,receipt_id:91}]}}});mount(configs[1]);await screen.findByText('Receipt detail');expect(screen.getByTestId('location')).toHaveTextContent('/payments/receipts/91');
});
test('late record response is discarded after navigation and its request is aborted',async()=>{
 let finish;axios.get.mockImplementationOnce(()=>new Promise(resolve=>finish=resolve)).mockResolvedValue({data:{status:200,activeJobData:{activeJobs:[{customer_job_id:8}]}}});mount(configs[4]);fireEvent.click(screen.getByText('Next record'));expect(await screen.findByTestId('editor')).toHaveTextContent(':8');expect(axios.get.mock.calls[0][1].signal.aborted).toBe(true);await act(async()=>finish({data:{status:200,...configs[4][3]}}));expect(screen.getByTestId('editor')).toHaveTextContent(':8');
});

test('payment records hydrate exact job/retainer references and request only business-scoped invoice snapshots',async()=>{
 axios.get.mockImplementation(url=>{
  if(url.includes('/getSinglePayment/'))return Promise.resolve({data:{status:200,activePaymentData:{activePayments:[{payment_id:7,customer_id:3,customer_job_id:19,retainer_id:23,billing_entity_id:5}]}}});
  if(url.includes('/lookup/'))return Promise.resolve({data:{customers:[{customer_id:3,display_name:'Selected client'}]}});
  if(url.includes('/getSingleJob/'))return Promise.resolve({data:{activeJobData:{activeJobs:[{customer_job_id:19,customer_id:3}]}}});
  if(url.includes('/getSingleRetainer/'))return Promise.resolve({data:{activeRetainerData:{activeRetainer:[{retainer_id:23,customer_id:3}]}}});
  return Promise.resolve({data:{status:200,customerInvoiceData:{customerInvoices:[]}}});
 });
 mount(configs[1]);const editor=await screen.findByTestId('editor');expect(editor).toHaveTextContent('"customerJobs":[{"customer_job_id":19');expect(editor).toHaveTextContent('"customerRetainers":[{"retainer_id":23');
 expect(axios.get.mock.calls.find(([url])=>url.includes('/customerByID/'))[1].params).toEqual({section:'invoices',entityId:5});
});

async function openPaymentDetail(role, action = 'view') {
 const payment = configs[1];
 axios.get.mockResolvedValue({ data: payment[3] });
 mount(payment, role, payment[1].replace('/delete', '/' + action));
 await screen.findByTestId('editor');
}

test.each(['view', 'delete'])('managers see the NSF permission line on the payment %s page', async action => {
 await openPaymentDetail('manager', action);
 expect(screen.getByText('Reversing a payment (NSF) requires an admin.')).toBeVisible();
 expect(screen.queryByRole('tab', { name: 'Reverse payment (NSF)' })).not.toBeInTheDocument();
});

test('admins retain the NSF reversal tab on the payment detail', async () => {
 await openPaymentDetail('admin');
 expect(screen.getByRole('tab', { name: 'Reverse payment (NSF)' })).toHaveAttribute('href', '/payments/receipts/legacy/7/reverse');
 expect(screen.queryByText('Reversing a payment (NSF) requires an admin.')).not.toBeInTheDocument();
});

test('a manager opening the reversal URL cannot load the payment or reversal controls', () => {
 const payment = configs[1];
 mount(payment, 'manager', payment[1].replace('/delete', '/reverse'));
 expect(screen.getByRole('alert')).toHaveTextContent('Only admins and super admins can reverse a payment (NSF).');
 expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/clients');
 expect(axios.get).not.toHaveBeenCalled();
 expect(screen.queryByTestId('editor')).not.toBeInTheDocument();
});

test('post-login return to a record action follows its permission and preserves allowed deep links', () => {
 const reverse = '/payments/receipts/legacy/7/reverse?entityId=3#details';
 const view = '/payments/receipts/legacy/7/view';
 expect(getPostLoginRoute('Manager', reverse)).toBe('/clients');
 expect(getPostLoginRoute('Admin', reverse)).toBe(reverse);
 expect(getPostLoginRoute('User', reverse)).toBe('/time-tracking/upload');
 expect(getPostLoginRoute('Manager', view)).toBe(view);
});
