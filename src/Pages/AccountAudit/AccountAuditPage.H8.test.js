import {render,screen,fireEvent,act,waitFor} from '@testing-library/react';
import AccountAuditPage from './AccountAuditPage';
import {context} from '../../App';
import {fetchAuditableCustomers,runAccountAudits,pollAuditJob} from '../../Services/ApiCalls/AccountAuditCalls';
jest.mock('../../App',()=>({context:require('react').createContext({})}));
jest.mock('../../Services/ApiCalls/AccountAuditCalls',()=>({fetchAuditableCustomers:jest.fn(),runAccountAudits:jest.fn(),pollAuditJob:jest.fn()}));
jest.mock('./AuditDetailDialog',()=>()=>null);
jest.mock('../../Components/BillingEntities/EntityPicker',()=>()=>null);
const response=name=>({customers:[{customer_id:10,display_name:name,last_app_invoice_total:100}],pagination:{totalCount:1,totalPages:1}});
function open(){render(<context.Provider value={{loggedInUser:{accountID:9001,userID:90013,displayName:'Admin Person'}}}><AccountAuditPage/></context.Provider>);}
function search(value){fireEvent.change(screen.getByPlaceholderText(/Search/),{target:{value}});fireEvent.click(screen.getByRole('button',{name:'Search',exact:true}));}
it('blocks selected audits while replacement data loads and after a failed read',async()=>{
 fetchAuditableCustomers.mockResolvedValueOnce(response('First client'));let reject;
 fetchAuditableCustomers.mockImplementationOnce(()=>new Promise((resolve,no)=>{reject=no;}));open();
 await screen.findByText('First client');fireEvent.click(screen.getAllByRole('checkbox')[1]);
 expect(screen.getByRole('button',{name:'Audit selected (1)'})).toBeEnabled();search('Second');
 await waitFor(()=>expect(reject).toBeDefined());expect(screen.getByRole('button',{name:'Audit selected (1)'})).toBeDisabled();
 expect(screen.getByRole('progressbar',{name:'Refreshing clients'})).toBeVisible();
 expect(screen.getByText('First client')).toBeVisible();
 await act(async()=>reject(new Error('Cannot load current balances')));
 expect(await screen.findByText('Cannot load current balances')).toBeVisible();expect(screen.getByRole('button',{name:'Audit selected (1)'})).toBeDisabled();
 expect(screen.queryByText('First client')).not.toBeInTheDocument();expect(runAccountAudits).not.toHaveBeenCalled();
});
it('a failed first load shows no empty result or count, and Retry restores the customers',async()=>{
 fetchAuditableCustomers.mockRejectedValueOnce(new Error('Audit list unavailable')).mockResolvedValue(response('Recovered client'));open();
 expect(await screen.findByRole('alert')).toHaveTextContent('Audit list unavailable');
 expect(screen.queryByText('No clients match.')).not.toBeInTheDocument();
 expect(screen.queryByText(/\d+ clients?/)).not.toBeInTheDocument();
 expect(screen.queryByRole('table')).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Retry'}));
 expect(await screen.findByText('Recovered client')).toBeVisible();
 expect(screen.queryByText('Audit list unavailable')).not.toBeInTheDocument();expect(fetchAuditableCustomers).toHaveBeenCalledTimes(2);
});
it('keeps the newest search when an older response finishes last',async()=>{
 fetchAuditableCustomers.mockResolvedValueOnce(response('First client'));let late;
 fetchAuditableCustomers.mockImplementationOnce(()=>new Promise(resolve=>{late=resolve;})).mockResolvedValueOnce(response('Newest client'));open();
 await screen.findByText('First client');search('Older');await waitFor(()=>expect(late).toBeDefined());search('Newest');await screen.findByText('Newest client');
 await act(async()=>late(response('Older client')));expect(screen.getByText('Newest client')).toBeVisible();expect(screen.queryByText('Older client')).not.toBeInTheDocument();
});

it('with Hide $0 on, the empty state says $0 balances are hidden and can show them',async()=>{
 fetchAuditableCustomers.mockResolvedValueOnce({customers:[],pagination:{totalCount:0,totalPages:1}}).mockResolvedValue(response('Zero client'));open();
 expect(await screen.findByText('No clients match.')).toBeVisible();
 expect(screen.getByText('Clients with a $0 app balance are hidden.')).toBeVisible();
 fireEvent.click(screen.getByRole('button',{name:'Show $0 balances'}));
 expect(await screen.findByText('Zero client')).toBeVisible();
 expect(fetchAuditableCustomers).toHaveBeenLastCalledWith(9001,90013,expect.objectContaining({hideZeroAppBalance:false,page:1}),undefined);
 expect(screen.getByLabelText('Hide $0 app balance')).not.toBeChecked();
});
it('once $0 balances are shown, the empty state no longer offers to show them',async()=>{
 fetchAuditableCustomers.mockResolvedValue({customers:[],pagination:{totalCount:0,totalPages:1}});open();
 await screen.findByText('No clients match.');
 fireEvent.click(screen.getByRole('button',{name:'Show $0 balances'}));
 await waitFor(()=>expect(fetchAuditableCustomers).toHaveBeenLastCalledWith(9001,90013,expect.objectContaining({hideZeroAppBalance:false}),undefined));
 await screen.findByText('No clients match.');
 expect(screen.queryByRole('button',{name:'Show $0 balances'})).not.toBeInTheDocument();
 expect(screen.queryByText('Clients with a $0 app balance are hidden.')).not.toBeInTheDocument();
});
it.each([
 ['stays open when an audit did not complete',[{customer_id:10,status:'failed'}],'0 of 1 audit(s) completed.',true],
 ['closes itself when every audit completed',[{customer_id:10,status:'completed'}],'1 of 1 audit(s) completed.',false]
])('the results message %s',async(_,results,text,stays)=>{
 fetchAuditableCustomers.mockResolvedValue(response('First client'));runAccountAudits.mockResolvedValue({results});open();
 await screen.findByText('First client');
 jest.useFakeTimers();
 try{
  fireEvent.click(screen.getByRole('button',{name:'Audit',exact:true}));
  await act(async()=>{});
  expect(screen.getByText(text)).toBeVisible();
  await act(async()=>{jest.advanceTimersByTime(9000);});
  await act(async()=>{jest.runOnlyPendingTimers();});
 }finally{jest.useRealTimers();}
 if(stays)expect(screen.getByText(text)).toBeVisible();
 else await waitFor(()=>expect(screen.queryByText(text)).not.toBeInTheDocument());
});

it('formats the filtered client count and explains the audit date and balance difference', async () => {
 const lastAudit = '2025-01-03T10:25:00';
 fetchAuditableCustomers.mockResolvedValue({
  customers: [{customer_id: 10, display_name: 'First client', last_audit_at: lastAudit, last_app_invoice_total: 90, last_audit_balance: 95, last_balance_difference: 5}],
  pagination: {totalCount: 1200, totalPages: 48}
 });
 open();
 expect(screen.getByRole('heading', {level: 1, name: 'Account audit'})).toBeVisible();
 expect(await screen.findByRole('group', {name: 'Clients'})).toHaveTextContent('1,200');
 const date = screen.getByText('Jan 3, 2025');
 fireEvent.mouseOver(date);
 expect(await screen.findByRole('tooltip')).toHaveTextContent('January 3, 2025 10:25 AM');
 fireEvent.mouseLeave(date);
 await waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument());
 fireEvent.mouseOver(screen.getByText('$5.00'));
 expect(await screen.findByRole('tooltip')).toHaveTextContent('Audit balance − app balance');
});

it('pauses after repeated status failures, resumes the same job and reports terminal failure', async () => {
 fetchAuditableCustomers.mockResolvedValue(response('First client'));
 runAccountAudits.mockResolvedValue({job_id:7,total:1});
 pollAuditJob.mockRejectedValue(new Error('Status unavailable'));
 open();
 await screen.findByText('First client');
 jest.useFakeTimers();
 try {
  fireEvent.click(screen.getByRole('button',{name:'Audit',exact:true}));
  await screen.findByText(/Running audits — 0 of 1 complete/);
  const tick=()=>act(async()=>{jest.advanceTimersByTime(2000);});
  for(let i=0;i<3;i++)await tick();
  expect(screen.getByRole('alert')).toHaveTextContent('Status unavailable');
  await tick();
  expect(pollAuditJob).toHaveBeenCalledTimes(3);
  pollAuditJob.mockResolvedValue({processing_status:'failed',results:[]});
  fireEvent.click(screen.getByRole('button',{name:'Resume checking'}));
  await tick();
  expect(pollAuditJob).toHaveBeenLastCalledWith(7,9001,90013,undefined);
  expect(runAccountAudits).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('alert')).toHaveTextContent('Audit job failed.');
  expect(screen.queryByText('0 of 0 audit(s) completed.')).not.toBeInTheDocument();
 } finally {jest.useRealTimers();}
});
