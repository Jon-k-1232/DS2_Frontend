import {render,screen} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {context} from '../../../../App';
import EditTransaction from './EditTransaction';
import {putEditTransaction} from '../../../../Services/ApiCalls/PutCalls';
jest.mock('axios',()=>({get:jest.fn(),post:jest.fn(),put:jest.fn()}));
jest.mock('../../../../App',()=>({context:require('react').createContext({})}));
jest.mock('../../../../Services/ApiCalls/PutCalls',()=>({putEditTransaction:jest.fn()}));
test.each([
 ['sent',{sent_locked:true,locked_invoice_number:'INV-7',locked_invoice_id:7}],
 ['recurring',{recurring_plan_id:9}]
])('a %s line shows its notice above the read-only work entry, with no edit controls',(_,lock)=>{
 render(<MemoryRouter><context.Provider value={{loggedInUser:{accountID:9001,userID:90013}}}><EditTransaction customerData={{}} transactionData={{transaction_id:42,customer_id:17,customer_name:'Local client',transaction_type:'Charge',total_transaction:75,...lock}} /></context.Provider></MemoryRouter>);
 expect(screen.getByRole('alert')).toBeVisible();
 expect(screen.getAllByRole('definition')).toHaveLength(11);
 expect(screen.getByRole('definition',{name:'Client Name:'})).toBeVisible();
 expect(screen.getByRole('definition',{name:'Client Name:'})).toHaveTextContent(/^Local client$/);
 expect(screen.getByRole('definition',{name:'Total Transaction:'})).toBeVisible();
 expect(screen.getByRole('definition',{name:'Total Transaction:'})).toHaveTextContent(/^\$75\.00$/);
 expect(screen.queryByRole('button',{name:/^Save (time entry|charge)$/})).not.toBeInTheDocument();
 expect(screen.queryByRole('button',{name:/submit/i})).not.toBeInTheDocument();
 expect(screen.queryByRole('button',{name:/delete/i})).not.toBeInTheDocument();
 expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
 expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
 expect(putEditTransaction).not.toHaveBeenCalled();
});
test('a recurring charge uses its period controls even while customer lookups are loading',()=>{
 render(<MemoryRouter><context.Provider value={{loggedInUser:{accountID:9001,userID:90013}}}><EditTransaction customerData={{}} transactionData={{transaction_id:42,customer_id:17,recurring_plan_id:9}} /></context.Provider></MemoryRouter>);
 expect(screen.getByRole('link',{name:'Open recurring plan'})).toHaveAttribute('href','/billing/recurring/9');
 expect(screen.queryByRole('button',{name:/^Save (time entry|charge)$/})).not.toBeInTheDocument();
 expect(putEditTransaction).not.toHaveBeenCalled();
});
