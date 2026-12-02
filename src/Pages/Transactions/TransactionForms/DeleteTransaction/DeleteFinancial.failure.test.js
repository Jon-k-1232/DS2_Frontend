import {render,screen,fireEvent,waitFor,act,within} from '@testing-library/react';
import {entitiesCall} from '../../../../Services/ApiCalls/BillingEntitiesCalls';
import {MemoryRouter} from 'react-router-dom';
import {context} from '../../../../App';
import DeletePayment from './DeletePayment';
import DeleteWriteOff from './DeleteWriteOff';
import DeleteRetainer from './DeleteRetainer';
import {deletePayment,deleteWriteOff,deleteRetainer} from '../../../../Services/ApiCalls/DeleteCalls';
import {fetchCustomerProfileInformation} from '../../../../Services/ApiCalls/FetchCalls';
jest.mock('../../../../App',()=>({context:require('react').createContext({})}));
jest.mock('../../../../Services/ApiCalls/DeleteCalls',()=>({deletePayment:jest.fn(),deleteWriteOff:jest.fn(),deleteRetainer:jest.fn()}));
jest.mock('../../../../Services/ApiCalls/FetchCalls',()=>({fetchCustomerProfileInformation:jest.fn()}));
jest.mock('../../../../Services/ApiCalls/BillingEntitiesCalls',()=>({entitiesCall:jest.fn()}));
jest.mock('../../../../Components/DataGrids/DataGrid',()=>({title,tableData})=><div>{`${title}: ${tableData.rows.length} rows`}</div>);
const cases=[
 ['payment',DeletePayment,'paymentData',{payment_id:2,payment_amount:-5,payment_date:'2026-08-31'},deletePayment,'Delete payment','Delete payment #2 for Local client, $5.00, dated Aug 31, 2026?'],
 ['write-off',DeleteWriteOff,'writeOffData',{writeoff_id:3,writeoff_amount:-2,writeoff_date:'2026-08-31'},deleteWriteOff,'Delete write-off','Delete write-off #3 for Local client, $2.00, dated Aug 31, 2026?'],
 ['retainer',DeleteRetainer,'retainerData',{retainer_id:4,starting_amount:-25,current_amount:-25},deleteRetainer,'Delete retainer','Delete retainer #4 for Local client, $25.00?']
];
function mount(Component,prop,row){
 const changed=jest.fn();
 render(<MemoryRouter><context.Provider value={{loggedInUser:{accountID:9001,userID:90013,accessLevel:'admin'}}}><Component {...{[prop]:{...row,customer_id:17,customer_name:'Local client'},customerData:{},setCustomerData:changed}} /></context.Provider></MemoryRouter>);
 return changed;
}
beforeEach(()=>{jest.clearAllMocks();entitiesCall.mockResolvedValue({entities:[{billing_entity_id:1,name:'Tax'},{billing_entity_id:2,name:'Advisory'}]});fetchCustomerProfileInformation.mockResolvedValue({status:200,customerPaymentData:{grid:{rows:[],columns:[]}}});});
for(const status of [409,500])test.each(cases)('%s delete displays an HTTP '+status+' refusal without clearing the record',async(_,Component,prop,row,remove,label,confirmation)=>{
 remove.mockRejectedValue({response:{status,data:{message:status===409?'This invoice is sent and locked.':'Unable to delete this record.'}}});
 const changed=mount(Component,prop,row);
 await waitFor(()=>expect(screen.getByRole('button',{name:label,exact:true})).toBeEnabled());
 fireEvent.click(screen.getByRole('button',{name:label,exact:true}));
 const dialog=screen.getByRole('dialog',{name:label});
 expect(dialog).toHaveTextContent(confirmation);
 expect(within(dialog).getAllByRole('button').map(button=>button.textContent)).toEqual(['Cancel',label]);
 expect(screen.getByRole('button',{name:'Cancel'})).toBeEnabled();
 fireEvent.click(within(dialog).getByRole('button',{name:label,exact:true}));
 expect(await screen.findByRole('alert')).toHaveTextContent(status===409?'sent and locked':'Unable to delete');
 expect(await screen.findByRole('button',{name:label,exact:true})).toBeEnabled();
 expect(changed).not.toHaveBeenCalled();
 expect(screen.getByText('Local client',{exact:true})).toBeInTheDocument();
});
test.each([
 ['server failure',()=>Promise.resolve({status:500,message:'Unable to check linked payments.'})],
 ['network failure',()=>Promise.reject(new Error('Network Error'))],
 ['incomplete response',()=>Promise.resolve({status:200})]
])('retainer deletion stays unavailable after a %s checking linked payments',async(_,load)=>{
 fetchCustomerProfileInformation.mockImplementation(load);
 mount(DeleteRetainer,'retainerData',{retainer_id:4,starting_amount:-25,current_amount:-25});
 expect(await screen.findByRole('alert')).toHaveTextContent(/linked payments|Network Error/i);
 expect(screen.getByRole('button',{name:'Delete retainer',exact:true})).toBeDisabled();
 expect(deleteRetainer).not.toHaveBeenCalled();
});

test('the retainer View tab loads and lists linked payments, with no delete controls',async()=>{
 fetchCustomerProfileInformation.mockResolvedValue({status:200,customerPaymentData:{grid:{rows:[{payment_id:8,retainer_id:4,payment_amount:-20},{payment_id:9,retainer_id:5}],columns:[]}}});
 render(<MemoryRouter><context.Provider value={{loggedInUser:{accountID:9001,userID:90013}}}><DeleteRetainer readOnly retainerData={{retainer_id:4,customer_id:17,current_amount:-25}} customerData={{}} setCustomerData={jest.fn()}/></context.Provider></MemoryRouter>);
 expect(await screen.findByText('Linked Transactions: 1 rows')).toBeInTheDocument();
 expect(fetchCustomerProfileInformation).toHaveBeenCalledWith(9001,90013,17,undefined,null,'payments');
 expect(screen.queryByText(/Before deletion/)).not.toBeInTheDocument();
 expect(screen.queryByRole('button',{name:/delete/i})).not.toBeInTheDocument();
});

test('a retainer root with a linked payment explains the dependency and disables deletion',async()=>{
 fetchCustomerProfileInformation.mockResolvedValue({status:200,customerPaymentData:{grid:{rows:[{payment_id:8,retainer_id:4,payment_amount:-20}],columns:[]}}});
 mount(DeleteRetainer,'retainerData',{retainer_id:4,current_amount:-25});
 expect(await screen.findByText('Before deletion, please remove the following items:')).toBeInTheDocument();
 expect(screen.getByRole('button',{name:'Delete retainer',exact:true})).toBeDisabled();
 expect(deleteRetainer).not.toHaveBeenCalled();
});

test.each([
 [true, {billing_entity_id:2,created_by_user_name:'Saved name',created_by_user_id:8,display_name:'Fall deposit',note:'For September',is_retainer_active:true}, ['Advisory','Saved name','Fall deposit','For September','Yes']],
 [false, {billing_entity_id:9,created_by_user_id:8,is_retainer_active:false}, ['—','Active user','—','—','No']],
 [false, {}, ['—','—','—','—','—']]
])('retainer details display the saved fields and activity flag (readOnly=%s)',async(readOnly,fields,values)=>{
 const customerData = {teamMembersList:{activeUserData:{activeUsers:[{user_id:8,display_name:'Active user'}]}}};
 render(<MemoryRouter><context.Provider value={{loggedInUser:{accountID:1,userID:2}}}><DeleteRetainer readOnly={readOnly} retainerData={{retainer_id:7,customer_id:1,...fields}} customerData={customerData}/></context.Provider></MemoryRouter>);
 await waitFor(()=>expect(screen.queryByRole('progressbar')).not.toBeInTheDocument());
 if(fields.billing_entity_id){
  await waitFor(()=>expect(entitiesCall).toHaveBeenCalledTimes(1));
  await act(async()=>{await Promise.resolve();});
 }else expect(entitiesCall).not.toHaveBeenCalled();
 await waitFor(()=>expect(screen.getByRole('definition',{name:'Billing business:'})).toHaveTextContent(values[0]));
 ['Billing business:', 'Created by:', 'Label:', 'Note:', 'Is Retainer Active:'].forEach((name,i)=>{
  expect(screen.getByRole('definition',{name})).toHaveTextContent(values[i]);
 });
 expect(screen.queryByRole('definition',{name:'Team member:'})).not.toBeInTheDocument();
});
