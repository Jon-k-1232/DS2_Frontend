import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import Customers from './CustomerGrid';
import { context } from '../../../App';
import { fetchCustomers } from '../../../Services/ApiCalls/FetchCalls';
import { mergeWorkspace } from '../../../Services/listViews';
jest.mock('../../../App', () => ({context:require('react').createContext({})}));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({fetchCustomers:jest.fn()}));
const mockPendingSaves = [];
jest.mock('../CustomerForms/AddCustomer/NewCustomer', () => props => (
 <>
  <input aria-label='Client draft'/>
  <button onClick={props.onSuccess}>Mock client saved</button>
  <button onClick={() => {
   props.setCustomerData({...props.customerData,customersList:{activeCustomerData:{partial:true,changes:{customers:[{customer_id:5,display_name:'Newly added',is_customer_active:true}]}}}});
   props.onSuccess();
  }}>Mock partial save</button>
  <button onClick={() => mockPendingSaves.push(props.onSuccess)}>Mock slow save</button>
 </>
));
jest.mock('../../../Components/DataGrids/PaginationGrid', () => props => <div>{props.renderToolbarContent?.()}{props.tableData.rows.map(r => <span key={r.customer_id}>{r.customer_name}</span>)}</div>);
it('ignores a slow earlier search that answers after a newer one failed, so Retry asks for the newer one',async()=>{
 const page=(searchTerm,rows)=>({customersList:{activeCustomerData:{grid:{rows,columns:[{field:'customer_name'}]},pagination:{page:1,limit:20,totalItems:rows.length},searchTerm}}});
 fetchCustomers.mockResolvedValue(page('',[]));
 render(<context.Provider value={{loggedInUser:{accountID:9001,userID:90013,token:'synthetic'}}}><Customers customerData={{}} setCustomerData={()=>{}}/></context.Provider>);
 expect(await screen.findByText('0 clients')).toBeInTheDocument();
 const pending=[];fetchCustomers.mockImplementation(()=>new Promise(resolve=>pending.push(resolve)));
 const search=screen.getByPlaceholderText('Search clients');
 fireEvent.change(search,{target:{value:'Ac'}});await waitFor(()=>expect(pending).toHaveLength(1));
 fireEvent.change(search,{target:{value:'Acme'}});await waitFor(()=>expect(pending).toHaveLength(2));
 await act(async()=>pending[1]({status:500,...page('Acme',[])}));
 await act(async()=>pending[0](page('Ac',[{customer_id:1,customer_name:'Obsolete client'}])));
 expect(search).toHaveValue('Acme');
 expect(screen.getByRole('alert')).toHaveTextContent('Clients could not be loaded.');
 fireEvent.click(screen.getByRole('button',{name:'Retry'}));
 expect(screen.queryByText('Obsolete client')).not.toBeInTheDocument();
 expect(fetchCustomers).toHaveBeenLastCalledWith(9001,90013,'synthetic',1,20,'Acme');
 await act(async()=>pending[2](page('Acme',[{customer_id:2,customer_name:'Acme Ltd'}])));
 expect(screen.getByText('Acme Ltd')).toBeInTheDocument();
});
it.each([
 ['rows',{customersList:{activeCustomerData:{grid:{rows:[{customer_id:1,customer_name:'First client'}],columns:[{field:'customer_name'}]},pagination:{totalItems:1}}}},'First client'],
 ['a failure',{status:500},'Clients could not be loaded.']
])('keeps %s that arrive while typed text is cleared again before the debounce',async(_name,response,shown)=>{
 jest.useFakeTimers();
 const pending=[];fetchCustomers.mockImplementation(()=>new Promise(resolve=>pending.push(resolve)));
 render(<context.Provider value={{loggedInUser:{accountID:9001,userID:90013,token:'synthetic'}}}><Customers customerData={{}} setCustomerData={()=>{}}/></context.Provider>);
 const requested=pending.length,search=screen.getByPlaceholderText('Search clients');
 fireEvent.change(search,{target:{value:'A'}});
 await act(async()=>pending[requested-1](response));
 fireEvent.change(search,{target:{value:''}});
 await act(async()=>{jest.advanceTimersByTime(300);});
 expect(screen.getByText(shown)).toBeInTheDocument();
 expect(fetchCustomers).toHaveBeenCalledTimes(requested);
 jest.useRealTimers();
});
const mountClients = () => render(<context.Provider value={{loggedInUser:{accountID:9001,userID:90013,token:'synthetic'}}}><Customers customerData={{}} setCustomerData={()=>{}}/></context.Provider>);
it('heads the page with the client count and the Add client action',async()=>{
 fetchCustomers.mockResolvedValue({customersList:{activeCustomerData:{grid:{rows:[],columns:[]},pagination:{totalItems:1234}}}});
 mountClients();
 const heading=screen.getByRole('heading',{level:1,name:'Clients'});
 expect(await screen.findByText('1,234 clients')).toBeInTheDocument();
 const add=screen.getByRole('button',{name:'Add client'});
 expect(heading.parentElement.parentElement).toContainElement(add);
 fireEvent.click(add);
 expect(screen.getByRole('dialog',{name:'Add client'})).toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Cancel'}));
 await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});
it('closes the Add client dialog and refreshes the list after a client is saved',async()=>{
 fetchCustomers.mockResolvedValue({customersList:{activeCustomerData:{grid:{rows:[],columns:[]},pagination:{totalItems:0}}}});
 mountClients();
 expect(await screen.findByText('0 clients')).toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Add client'}));
 const before=fetchCustomers.mock.calls.length;
 fireEvent.click(screen.getByRole('button',{name:'Mock client saved'}));
 await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
 await waitFor(()=>expect(fetchCustomers).toHaveBeenCalledTimes(before+1));
 expect(fetchCustomers).toHaveBeenCalledTimes(before+1);
});
it('a saved client whose response patches the client directory refreshes the list with exactly one read',async()=>{
 fetchCustomers.mockResolvedValue({customersList:{activeCustomerData:{grid:{rows:[],columns:[]},pagination:{totalItems:0}}}});
 const Harness=()=>{
  const [data,setData]=React.useState({customersList:{activeCustomerData:{activeCustomers:[],threshold:100,revision:0}}});
  return <Customers customerData={data} setCustomerData={update=>setData(previous=>mergeWorkspace(previous,update))}/>;
 };
 render(<context.Provider value={{loggedInUser:{accountID:9001,userID:90013,token:'synthetic'}}}><Harness/></context.Provider>);
 expect(await screen.findByText('0 clients')).toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Add client'}));
 const before=fetchCustomers.mock.calls.length;
 fireEvent.click(screen.getByRole('button',{name:'Mock partial save'}));
 await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
 await waitFor(()=>expect(fetchCustomers).toHaveBeenCalledTimes(before+1));
 expect(fetchCustomers).toHaveBeenCalledTimes(before+1);
});
it('a save that resolves after the dialog was cancelled and reopened refreshes the list but keeps the new draft open',async()=>{
 fetchCustomers.mockResolvedValue({customersList:{activeCustomerData:{grid:{rows:[],columns:[]},pagination:{totalItems:0}}}});
 mockPendingSaves.length=0;
 mountClients();
 expect(await screen.findByText('0 clients')).toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Add client'}));
 fireEvent.click(screen.getByRole('button',{name:'Mock slow save'}));
 fireEvent.click(screen.getByRole('button',{name:'Cancel'}));
 await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
 fireEvent.click(screen.getByRole('button',{name:'Add client'}));
 fireEvent.change(screen.getByLabelText('Client draft'),{target:{value:'Client B'}});
 const before=fetchCustomers.mock.calls.length;
 await act(async()=>mockPendingSaves[0]());
 expect(screen.getByRole('dialog',{name:'Add client'})).toBeInTheDocument();
 expect(screen.getByLabelText('Client draft')).toHaveValue('Client B');
 expect(fetchCustomers.mock.calls.length).toBeGreaterThan(before);
});
it('shows no client count when the clients cannot be loaded',async()=>{
 fetchCustomers.mockResolvedValue({status:500});
 mountClients();
 expect(await screen.findByRole('alert')).toHaveTextContent('Clients could not be loaded.');
 expect(screen.queryByText(/^[\d,]+ clients?$/)).not.toBeInTheDocument();
});
it('keeps focus and entered text in an open form when a delayed customer page arrives', async () => {
 const pending=[];fetchCustomers.mockImplementation(()=>new Promise(resolve=>pending.push(resolve)));
 render(<context.Provider value={{loggedInUser:{accountID:9001,userID:90013,token:'synthetic'}}}><Customers customerData={{}} setCustomerData={()=>{}} /><div role='dialog'><input aria-label='First name' /></div></context.Provider>);
 const first=screen.getByLabelText('First name');first.focus();fireEvent.change(first,{target:{value:'Mary Ann'}});
 await act(async()=>{for(const resolve of pending)resolve({customersList:{activeCustomerData:{grid:{rows:[],columns:[]},pagination:{totalItems:0}}}});});
 expect(first).toHaveFocus();expect(first).toHaveValue('Mary Ann');expect(screen.getByPlaceholderText('Search clients')).toHaveValue('');
});

it('a delayed customer page respects an already focused header action',async()=>{
 const pending=[];fetchCustomers.mockImplementation(()=>new Promise(resolve=>pending.push(resolve)));
 render(<context.Provider value={{loggedInUser:{accountID:9001,userID:90013,token:'synthetic'}}}><Customers customerData={{}} setCustomerData={()=>{}}/><button>About this page</button></context.Provider>);
 const help=screen.getByRole('button',{name:'About this page'});help.focus();
 await act(async()=>{for(const resolve of pending)resolve({customersList:{activeCustomerData:{grid:{rows:[],columns:[]},pagination:{totalItems:0}}}});});
 expect(help).toHaveFocus();
});
