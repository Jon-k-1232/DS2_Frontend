import {render,screen,fireEvent,waitFor,act,within} from '@testing-library/react';
import {entitiesCall} from '../../../../Services/ApiCalls/BillingEntitiesCalls';
import {MemoryRouter} from 'react-router-dom';
import {context} from '../../../../App';
import DeleteTimeOrCharge from './DeleteTimeOrCharge';
import DeletePayment from './DeletePayment';
import DeleteWriteOff from './DeleteWriteOff';
import DeleteRetainer from './DeleteRetainer';
import {deleteChargeOrTimeTransaction,deletePayment,deleteWriteOff,deleteRetainer} from '../../../../Services/ApiCalls/DeleteCalls';
import {fetchCustomerProfileInformation} from '../../../../Services/ApiCalls/FetchCalls';
jest.mock('../../../../App',()=>({context:require('react').createContext({})}));
jest.mock('../../../../Services/ApiCalls/DeleteCalls',()=>({deleteChargeOrTimeTransaction:jest.fn(),deletePayment:jest.fn(),deleteWriteOff:jest.fn(),deleteRetainer:jest.fn()}));
jest.mock('../../../../Services/ApiCalls/FetchCalls',()=>({fetchCustomerProfileInformation:jest.fn()}));
jest.mock('../../../../Components/DataGrids/DataGrid',()=>()=>null);
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};
const cases=[
 ['time entry',DeleteTimeOrCharge,'transactionData',{transaction_id:1,transaction_type:'Time',quantity:2,unit_cost:10,total_transaction:20,transaction_date:'2026-08-31'},deleteChargeOrTimeTransaction,'Delete time entry'],
 ['payment',DeletePayment,'paymentData',{payment_id:2,payment_amount:-5,payment_date:'2026-08-31'},deletePayment,'Delete payment'],
 ['write-off',DeleteWriteOff,'writeOffData',{writeoff_id:3,writeoff_amount:-2,writeoff_date:'2026-08-31'},deleteWriteOff,'Delete write-off'],
 ['retainer',DeleteRetainer,'retainerData',{retainer_id:4,starting_amount:-25,current_amount:-25},deleteRetainer,'Delete retainer']
];
beforeEach(()=>{entitiesCall.mockResolvedValue({entities:[]});fetchCustomerProfileInformation.mockResolvedValue({status:200,customerPaymentData:{grid:{rows:[],columns:[]}}});});
test.each(cases)('a confirmed %s delete keeps the dialog open and busy until it settles, and a double click sends one request',async(_,Component,prop,row,remove,label)=>{
 const pending=deferred();
 remove.mockReturnValue(pending.promise);
 render(<MemoryRouter><context.Provider value={{loggedInUser:{accountID:9001,userID:90013,accessLevel:'admin'}}}><Component {...{[prop]:{...row,customer_id:17,customer_name:'Local client'},customerData:{},setCustomerData:jest.fn()}} /></context.Provider></MemoryRouter>);
 await waitFor(()=>expect(screen.getByRole('button',{name:label,exact:true})).toBeEnabled());
 fireEvent.click(screen.getByRole('button',{name:label,exact:true}));
 const dialog=screen.getByRole('dialog',{name:label});
 const confirm=within(dialog).getByRole('button',{name:label,exact:true});
 fireEvent.click(confirm);
 fireEvent.click(confirm);
 expect(remove).toHaveBeenCalledTimes(1);
 expect(screen.getByRole('dialog',{name:label})).toBe(dialog);
 expect(confirm).toBeDisabled();
 expect(within(dialog).getByRole('button',{name:'Cancel'})).toBeDisabled();
 await act(async()=>pending.resolve({status:200,message:'Deleted.'}));
 await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
 expect(await screen.findByText('Deleted.')).toBeInTheDocument();
 expect(remove).toHaveBeenCalledTimes(1);
});
test.each(cases)('the %s delete button is right-aligned under the details card',async(_,Component,prop,row,remove,label)=>{
 render(<MemoryRouter><context.Provider value={{loggedInUser:{accountID:9001,userID:90013,accessLevel:'admin'}}}><Component {...{[prop]:{...row,customer_id:17,customer_name:'Local client'},customerData:{},setCustomerData:jest.fn()}} /></context.Provider></MemoryRouter>);
 const button=await screen.findByRole('button',{name:label,exact:true});
 expect(button.parentElement).toHaveStyle({display:'flex',justifyContent:'flex-end'});
 expect(button.parentElement.parentElement).not.toHaveStyle({textAlign:'center'});
});
