import {render,screen} from '@testing-library/react';
import InvoiceDetails from './InvoiceDetails';
import {context} from '../../../App';
jest.mock('../../../App',()=>({context:require('react').createContext({})}));
jest.mock('../../Corrections/InvoiceCorrections',()=>()=>null);
jest.mock('./InvoiceHistory',()=>()=>null);
jest.mock('../../../Services/ApiCalls/FetchCalls',()=>({fetchFileDownload:jest.fn()}));
const draw=invoiceDetails=>render(<context.Provider value={{loggedInUser:{accountID:1,userID:1}}}><InvoiceDetails invoiceData={{invoiceDetails:{customer_invoice_id:1,...invoiceDetails}}}/></context.Provider>);
const value=label=>screen.getByText(label).nextElementSibling.textContent;
it('labels the immutable issued credit separately from its later current balance',()=>{
 draw({total_amount_due:-25,due_date:'2026-10-15',current_remaining_balance:15,remaining_balance_on_invoice:-25});
 expect(screen.getByText(/Credit statement — no payment due at issuance/)).toBeInTheDocument();
 expect(screen.getByText('Issued credit balance:')).toBeInTheDocument();
 expect(value('Invoice Due Date:')).toBe('October 15, 2026 (No payment due)');
 expect(value('Amount Remaining:')).toBe('-25');
 expect(value('Current balance:')).toBe('15');
});
it('shows the recorded amount remaining beside the current balance on a debit statement',()=>{
 draw({total_amount_due:120,due_date:'2026-10-15',current_remaining_balance:0,remaining_balance_on_invoice:120});
 expect(value('Invoice Due Date:')).toBe('October 15, 2026');
 expect(value('Amount Remaining:')).toBe('120');
 expect(value('Current balance:')).toBe('0');
});
it('invents no due date for a credit statement recorded without one',()=>{
 draw({total_amount_due:-25});
 expect(value('Invoice Due Date:')).toBe('No payment due');
});
