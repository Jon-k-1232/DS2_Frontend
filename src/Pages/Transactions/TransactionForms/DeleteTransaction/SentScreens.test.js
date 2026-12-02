import {render,screen} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {context} from '../../../../App';
import DeleteTimeOrCharge from './DeleteTimeOrCharge';
import DeletePayment from './DeletePayment';
import DeleteWriteOff from './DeleteWriteOff';
import DeleteRetainer from './DeleteRetainer';
import EditWriteOff from '../EditTransaction/EditWriteOff';
import {fetchCustomerProfileInformation} from '../../../../Services/ApiCalls/FetchCalls';
jest.mock('../../../../App',()=>({context:require('react').createContext({})}));
jest.mock('../../../../Services/ApiCalls/DeleteCalls',()=>({deleteChargeOrTimeTransaction:jest.fn(),deletePayment:jest.fn(),deleteWriteOff:jest.fn(),deleteRetainer:jest.fn()}));
jest.mock('../../../../Services/ApiCalls/FetchCalls',()=>({fetchCustomerProfileInformation:jest.fn()}));
jest.mock('../../../../Components/DataGrids/DataGrid',()=>({title,tableData})=><div>{`${title}: ${tableData.rows.length} rows`}</div>);
beforeEach(()=>fetchCustomerProfileInformation.mockResolvedValue({status:200,customerPaymentData:{grid:{rows:[],columns:[]}}}));
const sent={customer_id:17,customer_name:'Local client',sent_locked:true,locked_invoice_number:'INV-2026-1',locked_invoice_id:10};
const mount=(Component,props)=>render(<MemoryRouter><context.Provider value={{loggedInUser:{accountID:9001,userID:90013,accessLevel:'admin'}}}><Component customerData={{}} setCustomerData={jest.fn()} {...props}/></context.Provider></MemoryRouter>);
const detailValues=()=>screen.getAllByRole('definition');
const shows=(name,value)=>{
 const shown=screen.getByRole('definition',{name});
 expect(shown).toBeVisible();
 expect(shown.textContent).toBe(value);
};
// Every label and value, in the order shown.
const expectDetails=pairs=>{
 const values=detailValues();
 expect(values).toHaveLength(pairs.length);
 pairs.forEach(([name,value],index)=>{
  expect(values[index]).toHaveAccessibleName(name);
  expect(values[index]).toBeVisible();
  expect(values[index].textContent).toBe(value);
 });
};

test.each([
 ['work',DeleteTimeOrCharge,'transactionData',{transaction_id:1,transaction_type:'Charge',quantity:2,unit_cost:10,total_transaction:20},11,'Total Transaction:','$20.00'],
 ['write-off',DeleteWriteOff,'writeOffData',{writeoff_id:3,writeoff_amount:-20,writeoff_date:'2026-08-31'},7,'Write-off Amount:','-$20.00'],
 ['retainer',DeleteRetainer,'retainerData',{retainer_id:4,starting_amount:-25,current_amount:-5},11,'Current Amount:','-$5.00']
])('the sent %s screen shows its lock above the read-only record while lookups are loading',async(_,Component,prop,row,count,label,amount)=>{
 mount(Component,{[prop]:{...row,...sent}});
 expect(await screen.findByRole('alert')).toHaveTextContent('Sent — locked · INV-2026-1');
 expect(detailValues()).toHaveLength(count);
 shows(label,amount);
 expect(screen.getByText('Local client')).toBeVisible();
 expect(screen.queryByRole('button',{name:/^Delete /})).not.toBeInTheDocument();
});

test('the sent payment screen renders its lock while lookups are loading',async()=>{
 mount(DeletePayment,{paymentData:{payment_id:2,...sent}});
 expect(await screen.findByRole('alert')).toHaveTextContent('Sent — locked · INV-2026-1');
 expect(screen.queryByRole('button',{name:/^Delete /})).not.toBeInTheDocument();
});

test('a sent retainer still lists its linked payments, without delete instructions',async()=>{
 fetchCustomerProfileInformation.mockResolvedValue({status:200,customerPaymentData:{grid:{rows:[{payment_id:8,retainer_id:4}],columns:[]}}});
 mount(DeleteRetainer,{retainerData:{retainer_id:4,...sent}});
 expect(await screen.findByText('Linked Transactions: 1 rows')).toBeInTheDocument();
 expect(screen.queryByText(/Before deletion/)).not.toBeInTheDocument();
 expect(screen.queryByRole('button',{name:/^Delete /})).not.toBeInTheDocument();
});

test('a sent write-off opened for editing shows its seven-row record and cannot be submitted',()=>{
 mount(EditWriteOff,{writeOffData:{writeoff_id:3,writeoff_amount:-20,writeoff_date:'2026-08-31',transaction_id:44,...sent}});
 expect(screen.getByRole('alert')).toHaveTextContent('Sent — locked · INV-2026-1');
 expect(detailValues()).toHaveLength(7);
 shows('Date:','Aug 31, 2026');
 shows('Client ID:','Local client');
 shows('Transaction ID:','44');
 expect(screen.queryByRole('button',{name:'Save write-off'})).not.toBeInTheDocument();
 expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});

test.each([['delete',DeleteWriteOff],['edit',EditWriteOff]])('the %s write-off screen shows the recorded job ID of a job that has no job name',(_,Component)=>{
 mount(Component,{
  customerData:{accountJobsList:{activeJobData:{activeJobs:[{customer_job_id:12,job_description:'Payroll'}]}}},
  writeOffData:{writeoff_id:3,writeoff_amount:-20,writeoff_date:'2026-08-31',customer_job_id:12,...sent}
 });
 shows('Job ID:','12');
});

test('a recurring charge shows its notice above the read-only work entry',()=>{
 mount(DeleteTimeOrCharge,{transactionData:{transaction_id:42,customer_id:17,customer_name:'Local client',recurring_plan_id:9,total_transaction:75}});
 expect(screen.getByRole('link',{name:'Open recurring plan'})).toBeVisible();
 expect(detailValues()).toHaveLength(11);
 shows('Total Transaction:','$75.00');
 expect(screen.queryByRole('button',{name:/^Delete /})).not.toBeInTheDocument();
});

test('a sent payment keeps all seven labeled details visible with the lock and no delete control', () => {
 const paymentData = {
  payment_id: 2, sent_locked: true, locked_invoice_id: 10, locked_invoice_number: 'INV-10',
  payment_date: '2026-06-08', customer_name: 'Sample client', is_transaction_billable: false,
  form_of_payment: 'Check', payment_reference_number: 'REF-42', payment_amount: '43.21'
 };
 render(<MemoryRouter><context.Provider value={{ loggedInUser: {} }}><DeletePayment paymentData={paymentData} readOnly /></context.Provider></MemoryRouter>);
 expect(screen.getByRole('alert')).toHaveTextContent('Sent — locked');
 expectDetails([['Payment Date:', 'Jun 8, 2026'], ['Client Name:', 'Sample client'], ['Is Transaction Billable:', 'false'], ['Payment on Invoice:', 'INV-10'],
  ['Form of Payment:', 'Check'], ['Payment Reference Number:', 'REF-42'], ['Payment Amount:', '$43.21']]);
 expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
});

test('a work entry formats its date and money and keeps every field in order', () => {
 mount(DeleteTimeOrCharge, {
  customerData: {
   accountJobsList: { activeJobData: { activeJobs: [{ customer_job_id: 8, job_description: 'Payroll' }] } },
   teamMembersList: { activeUserData: { activeUsers: [{ user_id: 3, display_name: 'Reviewer' }] } }
  },
  transactionData: {
   transaction_id: 5, customer_id: 17, customer_name: 'Local client', customer_job_id: 8, logged_for_user_id: 3,
   transaction_date: '2026-08-31', transaction_type: 'Charge', quantity: 2, unit_cost: '617.25', total_transaction: '1234.50',
   detailed_work_description: 'Prepare return', is_excess_to_subscription: false, is_transaction_billable: true
  }
 });
 expectDetails([['Selected Date:', 'Aug 31, 2026'], ['Client Name:', 'Local client'], ['Job Description:', 'Payroll'],
  ['Detailed Job Description:', 'Prepare return'], ['Team Member:', 'Reviewer'], ['Is In Addition to Monthly Charge:', 'false'],
  ['Is Transaction Billable:', 'true'], ['Transaction Type:', 'Charge'], ['Quantity:', '2.00'], ['Unit Cost:', '$617.25'],
  ['Total Transaction:', '$1,234.50']]);
 expect(screen.getByRole('button', { name: 'Delete charge' })).toBeEnabled();
});

test.each([[0.1667, '0.1667'], ['1.5', '1.50']])('a work entry shows the quantity %p as %s', (quantity, text) => {
 mount(DeleteTimeOrCharge, { transactionData: { transaction_id: 5, customer_id: 17, transaction_type: 'Time', quantity, unit_cost: 100, total_transaction: 25 } });
 shows('Quantity:', text);
});

test('a payment formats its date and a negative amount with separators', () => {
 mount(DeletePayment, {
  paymentData: {
   payment_id: 2, customer_id: 17, customer_name: 'Local client', payment_date: '2026-06-08', payment_amount: '-1234.5',
   form_of_payment: 'Check', payment_reference_number: 'REF-42', is_transaction_billable: false, invoice_number: 'INV-10'
  }
 });
 expectDetails([['Payment Date:', 'Jun 8, 2026'], ['Client Name:', 'Local client'], ['Is Transaction Billable:', 'false'], ['Payment on Invoice:', 'INV-10'],
  ['Form of Payment:', 'Check'], ['Payment Reference Number:', 'REF-42'], ['Payment Amount:', '-$1,234.50']]);
 expect(screen.getByRole('button', { name: 'Delete payment' })).toBeEnabled();
});
