import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import Customers from './CustomerGrid';
import { context } from '../../../App';
import { fetchCustomers } from '../../../Services/ApiCalls/FetchCalls';
jest.mock('../../../App', () => ({context:require('react').createContext({})}));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({fetchCustomers:jest.fn()}));
jest.mock('../CustomerForms/AddCustomer/NewCustomer', () => () => null);
jest.mock('../../../Components/DataGrids/PaginationGrid', () => props => <div>{props.renderToolbarContent()}{props.tableData.rows.map(r => <span key={r.customer_id}>{r.customer_name}</span>)}</div>);
it('ignores a slow earlier search that answers after a newer one failed, so Retry asks for the newer one',async()=>{
 const page=(searchTerm,rows)=>({customersList:{activeCustomerData:{grid:{rows,columns:[{field:'customer_name'}]},pagination:{page:1,limit:20,totalItems:rows.length},searchTerm}}});
 fetchCustomers.mockResolvedValue(page('',[]));
 render(<context.Provider value={{loggedInUser:{accountID:9001,userID:90013,token:'synthetic'}}}><Customers customerData={{}} setCustomerData={()=>{}}/></context.Provider>);
 await act(async()=>{});
 const pending=[];fetchCustomers.mockImplementation(()=>new Promise(resolve=>pending.push(resolve)));
 const search=screen.getByPlaceholderText('Search customers');
 fireEvent.change(search,{target:{value:'Ac'}});await waitFor(()=>expect(pending).toHaveLength(1));
 fireEvent.change(search,{target:{value:'Acme'}});await waitFor(()=>expect(pending).toHaveLength(2));
 await act(async()=>pending[1]({status:500,...page('Acme',[])}));
 await act(async()=>pending[0](page('Ac',[{customer_id:1,customer_name:'Obsolete client'}])));
 expect(search).toHaveValue('Acme');
 expect(screen.getByRole('alert')).toHaveTextContent('Customers could not be loaded.');
 fireEvent.click(screen.getByRole('button',{name:'Retry'}));
 expect(screen.queryByText('Obsolete client')).not.toBeInTheDocument();
 expect(fetchCustomers).toHaveBeenLastCalledWith(9001,90013,'synthetic',1,20,'Acme');
 await act(async()=>pending[2](page('Acme',[{customer_id:2,customer_name:'Acme Ltd'}])));
 expect(screen.getByText('Acme Ltd')).toBeInTheDocument();
});
it.each([
 ['rows',{customersList:{activeCustomerData:{grid:{rows:[{customer_id:1,customer_name:'First client'}],columns:[{field:'customer_name'}]},pagination:{totalItems:1}}}},'First client'],
 ['a failure',{status:500},'Customers could not be loaded.']
])('keeps %s that arrive while typed text is cleared again before the debounce',async(_name,response,shown)=>{
 jest.useFakeTimers();
 const pending=[];fetchCustomers.mockImplementation(()=>new Promise(resolve=>pending.push(resolve)));
 render(<context.Provider value={{loggedInUser:{accountID:9001,userID:90013,token:'synthetic'}}}><Customers customerData={{}} setCustomerData={()=>{}}/></context.Provider>);
 const requested=pending.length,search=screen.getByPlaceholderText('Search customers');
 fireEvent.change(search,{target:{value:'A'}});
 await act(async()=>pending[requested-1](response));
 fireEvent.change(search,{target:{value:''}});
 await act(async()=>{jest.advanceTimersByTime(300);});
 expect(screen.getByText(shown)).toBeInTheDocument();
 expect(fetchCustomers).toHaveBeenCalledTimes(requested);
 jest.useRealTimers();
});
it('keeps focus and entered text in an open form when a delayed customer page arrives', async () => {
 const pending=[];fetchCustomers.mockImplementation(()=>new Promise(resolve=>pending.push(resolve)));
 render(<context.Provider value={{loggedInUser:{accountID:9001,userID:90013,token:'synthetic'}}}><Customers customerData={{}} setCustomerData={()=>{}} /><div role='dialog'><input aria-label='First name' /></div></context.Provider>);
 const first=screen.getByLabelText('First name');first.focus();fireEvent.change(first,{target:{value:'Mary Ann'}});
 await act(async()=>{for(const resolve of pending)resolve({customersList:{activeCustomerData:{grid:{rows:[],columns:[]},pagination:{totalItems:0}}}});});
 expect(first).toHaveFocus();expect(first).toHaveValue('Mary Ann');expect(screen.getByPlaceholderText('Search customers')).toHaveValue('');
});

it('a delayed customer page respects an already focused header action',async()=>{
 const pending=[];fetchCustomers.mockImplementation(()=>new Promise(resolve=>pending.push(resolve)));
 render(<context.Provider value={{loggedInUser:{accountID:9001,userID:90013,token:'synthetic'}}}><Customers customerData={{}} setCustomerData={()=>{}}/><button>About this page</button></context.Provider>);
 const help=screen.getByRole('button',{name:'About this page'});help.focus();
 await act(async()=>{for(const resolve of pending)resolve({customersList:{activeCustomerData:{grid:{rows:[],columns:[]},pagination:{totalItems:0}}}});});
 expect(help).toHaveFocus();
});
