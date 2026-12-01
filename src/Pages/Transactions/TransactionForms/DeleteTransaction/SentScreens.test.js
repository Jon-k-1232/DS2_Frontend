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
const tableRows=()=>screen.getAllByRole('row');

test.each([
 ['work',DeleteTimeOrCharge,'transactionData',{transaction_id:1,transaction_type:'Charge',quantity:2,unit_cost:10,total_transaction:20},11,'Total Transaction: 20'],
 ['write-off',DeleteWriteOff,'writeOffData',{writeoff_id:3,writeoff_amount:-20,writeoff_date:'2026-08-31'},7,'Write-off Amount: -20'],
 ['retainer',DeleteRetainer,'retainerData',{retainer_id:4,starting_amount:-25,current_amount:-5},8,'Current Amount: -5']
])('the sent %s screen shows its lock above the read-only record while lookups are loading',async(_,Component,prop,row,count,amount)=>{
 mount(Component,{[prop]:{...row,...sent}});
 expect(await screen.findByRole('alert')).toHaveTextContent('Sent — locked · INV-2026-1');
 expect(tableRows()).toHaveLength(count);
 expect(screen.getByRole('row',{name:amount})).toBeVisible();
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
 expect(tableRows()).toHaveLength(7);
 expect(screen.getByRole('row',{name:'Date: August 31, 2026'})).toBeVisible();
 expect(screen.getByRole('row',{name:'Client ID: Local client'})).toBeVisible();
 expect(screen.getByRole('row',{name:'Transaction ID: 44'})).toBeVisible();
 expect(screen.queryByRole('button',{name:'Submit'})).not.toBeInTheDocument();
 expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});

test.each([['delete',DeleteWriteOff],['edit',EditWriteOff]])('the %s write-off screen shows the recorded job ID of a job that has no job name',(_,Component)=>{
 mount(Component,{
  customerData:{accountJobsList:{activeJobData:{activeJobs:[{customer_job_id:12,job_description:'Payroll'}]}}},
  writeOffData:{writeoff_id:3,writeoff_amount:-20,writeoff_date:'2026-08-31',customer_job_id:12,...sent}
 });
 expect(screen.getByRole('row',{name:'Job ID: 12'})).toBeVisible();
});

test('a recurring charge shows its notice above the read-only work entry',()=>{
 mount(DeleteTimeOrCharge,{transactionData:{transaction_id:42,customer_id:17,customer_name:'Local client',recurring_plan_id:9,total_transaction:75}});
 expect(screen.getByRole('link',{name:'Open recurring plan'})).toBeVisible();
 expect(tableRows()).toHaveLength(11);
 expect(screen.getByRole('row',{name:'Total Transaction: 75'})).toBeVisible();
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
 for (const name of ['Payment Date: June 08, 2026', 'Client Name: Sample client', 'Is Transaction Billable: false', 'Payment on Invoice: INV-10',
  'Form of Payment: Check', 'Payment Reference Number: REF-42', 'Payment Amount: 43.21']) {
  expect(screen.getByRole('row', { name })).toBeVisible();
 }
 expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
});
