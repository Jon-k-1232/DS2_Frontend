import { render,screen } from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import ReversePayment from './ReversePayment';
import { context } from '../../../../App';
import { postReversePayment } from '../../../../Services/ApiCalls/PostCalls';
jest.mock('../../../../App',()=>({context:require('react').createContext({})}));
jest.mock('../../../../Services/ApiCalls/PostCalls',()=>({postReversePayment:jest.fn()}));
jest.mock('../../../../Services/ApiCalls/DeleteCalls',()=>({deletePayment:jest.fn()}));
it('replaces ordinary reversal controls with the audited exception link above the saved details of a locked payment',()=>{
 render(<MemoryRouter><context.Provider value={{loggedInUser:{accountID:9001,userID:90013,accessLevel:'admin'}}}><ReversePayment paymentData={{payment_id:2,payment_amount:-100,sent_locked:true,locked_invoice_id:7,locked_invoice_number:'INV-7'}} /></context.Provider></MemoryRouter>);
 expect(screen.getAllByRole('alert')).toHaveLength(1);
 expect(screen.getByRole('alert')).toHaveTextContent('Sent — locked · INV-7');
 const amount=screen.getByRole('definition',{name:'Payment Amount:'});
 expect(amount).toBeVisible();
 expect(amount).toHaveTextContent(/^-\$100\.00$/);
 // eslint-disable-next-line no-bitwise
 expect(screen.getByRole('alert').compareDocumentPosition(amount)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
 expect(screen.getAllByRole('button').map(button=>button.textContent)).toEqual(['Open invoice history']);
 expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
 expect(postReversePayment).not.toHaveBeenCalled();
});
