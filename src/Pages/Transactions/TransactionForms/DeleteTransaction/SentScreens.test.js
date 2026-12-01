import {render,screen} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {context} from '../../../../App';
import DeleteTimeOrCharge from './DeleteTimeOrCharge';
import DeletePayment from './DeletePayment';
import DeleteWriteOff from './DeleteWriteOff';
import DeleteRetainer from './DeleteRetainer';
jest.mock('../../../../App',()=>({context:require('react').createContext({})}));
jest.mock('../../../../Services/ApiCalls/DeleteCalls',()=>({deleteChargeOrTimeTransaction:jest.fn(),deletePayment:jest.fn(),deleteWriteOff:jest.fn(),deleteRetainer:jest.fn()}));
jest.mock('../../../../Services/ApiCalls/FetchCalls',()=>({fetchCustomerProfileInformation:jest.fn(async()=>({customerPaymentData:{grid:{rows:[],columns:[]}}}))}));
jest.mock('../../../../Components/DataGrids/DataGrid',()=>()=>null);
test.each([
 ['work',DeleteTimeOrCharge,'transactionData',{transaction_id:1}],
 ['payment',DeletePayment,'paymentData',{payment_id:2}],
 ['write-off',DeleteWriteOff,'writeOffData',{writeoff_id:3}],
 ['retainer',DeleteRetainer,'retainerData',{retainer_id:4}]
])('the sent %s screen renders its lock while lookups are loading',async(_,Component,prop,row)=>{
 const data={...row,customer_id:17,sent_locked:true,locked_invoice_number:'INV-2026-1',locked_invoice_id:10};
 const props={[prop]:data,customerData:{},setCustomerData:jest.fn()};
 const view=render(<MemoryRouter><context.Provider value={{loggedInUser:{accountID:9001,userID:90013,accessLevel:'admin'}}}><Component {...props}/></context.Provider></MemoryRouter>);
 expect(await screen.findByRole('alert')).toHaveTextContent('Sent — locked · INV-2026-1');
 expect(screen.queryByRole('button',{name:/^Delete /})).not.toBeInTheDocument();
 view.unmount();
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
