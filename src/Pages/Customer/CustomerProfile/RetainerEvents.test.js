import {act,render,screen,fireEvent,waitFor,within} from '@testing-library/react';
import RetainerEvents from './RetainerEvents';
import {context} from '../../../App';
import {retainerEventsCall} from '../../../Services/ApiCalls/LedgerReviewCalls';
jest.mock('../../../App',()=>({context:require('react').createContext({})}));
jest.mock('../../../Services/ApiCalls/LedgerReviewCalls',()=>({retainerEventsCall:jest.fn()}));
const data={status:200,available:80,lockedInvoice:'INV-1',events:[{event_id:1,event_date:'2026-09-25',kind:'adjustment',direction:'increase',amount:10,available_before:70,available_after:80,reason:'Opening correction',actor_id:2,actor_name:'Ada Admin',created_at:'2026-09-25T12:00:00Z'}]};
const draw=(more={})=>render(<context.Provider value={{loggedInUser:{accountID:1,userID:2,accessLevel:'admin'}}}><RetainerEvents rows={[{retainer_id:7,display_name:'Funds'}]} {...more}/></context.Provider>);
const fill=async()=>{await screen.findByText('Available credit: $80.00');for(const [label,value] of [['Amount','30'],['Method','Check'],['Reference','REF-1'],['Reason','Client refund']])fireEvent.change(screen.getByLabelText(new RegExp(`^${label}`)),{target:{value}});};
beforeEach(()=>{jest.clearAllMocks();retainerEventsCall.mockImplementation(a=>Promise.resolve(a.body?{status:200,message:'Recorded'}:data));});
it.each(['garbage','-1','0','1.001'])('explains invalid amount %s without showing a NaN balance',async value=>{
 draw();await screen.findByText('Available credit: $80.00');fireEvent.change(screen.getByLabelText('Amount'),{target:{value}});
 expect(screen.getByText(/Enter a positive amount with at most two decimal places/)).toBeInTheDocument();
 expect(screen.queryByText(/\$NaN/)).not.toBeInTheDocument();
 expect(screen.getByRole('button',{name:'Review event'})).toBeDisabled();
});
it('shows the sent boundary and immutable event history',async()=>{draw();expect(await screen.findByText(/Original records are locked to INV-1/)).toBeInTheDocument();expect(screen.getByText('Opening correction')).toBeInTheDocument();expect(screen.getByRole('button',{name:'Review event'})).toBeDisabled();});
it('requires confirmation and records actor-attributed refund fields then refreshes',async()=>{const onChanged=jest.fn();draw({onChanged});await fill();fireEvent.click(screen.getByRole('button',{name:'Review event'}));expect(screen.getByText(/Availability changes from \$80.00 to \$50.00/)).toBeInTheDocument();expect(retainerEventsCall).toHaveBeenCalledTimes(1);fireEvent.click(screen.getByRole('button',{name:'Confirm record event'}));await waitFor(()=>expect(onChanged).toHaveBeenCalledTimes(1));expect(retainerEventsCall).toHaveBeenCalledWith(expect.objectContaining({retainerID:7,body:expect.objectContaining({kind:'refund',amount:'30.00',direction:'decrease',method:'Check',reference:'REF-1',reason:'Client refund'})}));});
it('does not submit unavailable funds and invalidates confirmation when amount changes',async()=>{draw();await fill();fireEvent.click(screen.getByRole('button',{name:'Review event'}));fireEvent.change(screen.getByLabelText('Amount'),{target:{value:'81'}});expect(screen.queryByRole('button',{name:'Confirm record event'})).not.toBeInTheDocument();expect(screen.getByRole('button',{name:'Review event'})).toBeDisabled();expect(screen.getByText(/amount exceeds available credit/)).toBeInTheDocument();});
it('supports increasing an exhausted chain without refund evidence',async()=>{retainerEventsCall.mockResolvedValue({...data,available:0});draw();await screen.findByText('Available credit: $0.00');fireEvent.mouseDown(screen.getByLabelText('Event type'));fireEvent.click(screen.getByRole('option',{name:'Adjustment'}));fireEvent.mouseDown(screen.getByLabelText('Direction'));fireEvent.click(screen.getByRole('option',{name:'Increase credit'}));fireEvent.change(screen.getByLabelText('Amount'),{target:{value:'50'}});fireEvent.change(screen.getByLabelText(/^Reason/),{target:{value:'Restore credit'}});expect(screen.getByText(/Available after event: \$50.00/)).toBeInTheDocument();expect(screen.getByRole('button',{name:'Review event'})).not.toBeDisabled();});
it('keeps failed submissions reviewable and shows load failures',async()=>{retainerEventsCall.mockImplementation(a=>Promise.resolve(a.body?{status:409,message:'Credit changed; retry'}:data));draw();await fill();fireEvent.click(screen.getByRole('button',{name:'Review event'}));fireEvent.click(screen.getByRole('button',{name:'Confirm record event'}));expect(await screen.findByText('Credit changed; retry')).toBeInTheDocument();expect(screen.getByLabelText('Amount')).toHaveValue('30');});
it('shows read errors and empty retainer guidance',async()=>{
 retainerEventsCall.mockResolvedValueOnce({status:500,message:'Unable to load'}).mockResolvedValue({...data,events:[]});
 const {unmount}=draw();
 expect(screen.getByRole('status',{name:'Loading retainer events'})).toBeVisible();
 expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load');
 fireEvent.click(screen.getByRole('button',{name:'Retry'}));
 expect(await screen.findByText('No retainer events recorded.')).toBeVisible();
 expect(screen.queryByRole('table')).not.toBeInTheDocument();
 unmount();draw({rows:[]});expect(screen.getByText(/Record a retainer receipt/)).toBeInTheDocument();
});
it('selects newly loaded roots and replaces a selection when the customer changes',async()=>{
 const view=rows=><context.Provider value={{loggedInUser:{accountID:1,userID:2,accessLevel:'admin'}}}><RetainerEvents rows={rows}/></context.Provider>;
 const {rerender}=render(view([]));expect(retainerEventsCall).not.toHaveBeenCalled();
 rerender(view([{retainer_id:7,display_name:'First client'}]));await screen.findByText('Available credit: $80.00');expect(retainerEventsCall).toHaveBeenLastCalledWith(expect.objectContaining({retainerID:7}));
 rerender(view([{retainer_id:8,display_name:'Next client'}]));await waitFor(()=>expect(retainerEventsCall).toHaveBeenLastCalledWith(expect.objectContaining({retainerID:8})));
});

it('confirms in a dialog that names the retainer, amount and balances, and locks both buttons while the event is saved',async()=>{
 let finish;retainerEventsCall.mockImplementation(a=>a.body?new Promise(resolve=>{finish=resolve;}):Promise.resolve(data));
 const onChanged=jest.fn();draw({onChanged});await fill();
 fireEvent.click(screen.getByRole('button',{name:'Review event'}));
 const dialog=screen.getByRole('dialog',{name:'Record retainer event'});
 expect(dialog).toHaveAccessibleDescription('Confirm refund of $30.00 on retainer #7 Funds. Availability changes from $80.00 to $50.00. Saved events cannot be edited.');
 expect(within(dialog).getAllByRole('button').map(b=>b.textContent)).toEqual(['Cancel','Confirm record event']);
 expect(within(dialog).getByRole('button',{name:'Cancel'})).toHaveClass('MuiButton-text');
 expect(within(dialog).getByRole('button',{name:'Confirm record event'})).toHaveClass('MuiButton-containedPrimary');
 fireEvent.click(within(dialog).getByRole('button',{name:'Confirm record event'}));
 fireEvent.click(within(dialog).getByRole('button',{name:'Confirm record event'}));
 expect(within(dialog).getByRole('button',{name:'Cancel'})).toBeDisabled();
 expect(within(dialog).getByRole('button',{name:'Confirm record event'})).toBeDisabled();
 expect(retainerEventsCall.mock.calls.filter(([a])=>a.body)).toHaveLength(1);
 await act(async()=>finish({status:200,message:'Recorded'}));
 await waitFor(()=>expect(onChanged).toHaveBeenCalledTimes(1));
 expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
it('Cancel in the confirmation records nothing and keeps the draft',async()=>{
 draw();await fill();
 fireEvent.click(screen.getByRole('button',{name:'Review event'}));
 fireEvent.click(within(screen.getByRole('dialog',{name:'Record retainer event'})).getByRole('button',{name:'Cancel'}));
 expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
 expect(retainerEventsCall.mock.calls.filter(([a])=>a.body)).toHaveLength(0);
 expect(screen.getByLabelText('Amount')).toHaveValue('30');
});

it('sends an Idempotency-Key; after a server error it re-reads the history, warns, and replays the same key on retry',async()=>{
 let posts=0;
 retainerEventsCall.mockImplementation(a=>{
  if(!a.body)return Promise.resolve(data);
  posts+=1;
  return Promise.resolve(posts===1?{status:500,message:'The server did not confirm the request.',unconfirmed:true}:{status:200,message:'Recorded'});
 });
 draw();await fill();
 const reads=()=>retainerEventsCall.mock.calls.filter(([a])=>!a.body);
 const writes=()=>retainerEventsCall.mock.calls.filter(([a])=>a.body).map(([a])=>a.key);
 fireEvent.click(screen.getByRole('button',{name:'Review event'}));fireEvent.click(screen.getByRole('button',{name:'Confirm record event'}));
 expect(await screen.findByText(/Saving could not be confirmed.*The event may have been recorded.*inspect the events below before submitting again/)).toBeVisible();
 expect(reads()).toHaveLength(2);
 expect(screen.queryByText('Recorded')).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Review event'}));fireEvent.click(screen.getByRole('button',{name:'Confirm record event'}));
 expect(await screen.findByText('Recorded')).toBeVisible();
 expect(writes()).toHaveLength(2);
 expect(writes()[0]).toEqual(expect.any(String));
 expect(writes()[1]).toBe(writes()[0]);
 expect(screen.queryByText(/could not be confirmed/)).not.toBeInTheDocument();
});
// A different UUID on every call, so a regenerated key shows up as a different key.
const withDistinctUuids=async run=>{
 const original=window.crypto.randomUUID;let uuids=0;
 Object.defineProperty(window.crypto,'randomUUID',{configurable:true,value:()=>`key-${++uuids}`});
 try{await run();}finally{Object.defineProperty(window.crypto,'randomUUID',{configurable:true,value:original});}
};
it('keeps the Idempotency-Key when a retry gets a 409, and replays it on the next attempt',()=>withDistinctUuids(async()=>{
 let posts=0;
 retainerEventsCall.mockImplementation(a=>{
  if(!a.body)return Promise.resolve(data);
  posts+=1;
  if(posts===1)return Promise.resolve({status:500,message:'The server did not confirm the request.',unconfirmed:true});
  if(posts===2)return Promise.resolve({status:409,message:'Still in progress'});
  return Promise.resolve({status:200,message:'Recorded'});
 });
 draw();await fill();
 const writes=()=>retainerEventsCall.mock.calls.filter(([a])=>a.body).map(([a])=>a.key);
 const submit=()=>{fireEvent.click(screen.getByRole('button',{name:'Review event'}));fireEvent.click(screen.getByRole('button',{name:'Confirm record event'}));};
 submit();
 expect(await screen.findByText(/Saving could not be confirmed/)).toBeVisible();
 submit();
 expect(await screen.findByText('Still in progress')).toBeVisible();
 submit();
 expect(await screen.findByText('Recorded')).toBeVisible();
 expect(writes()).toEqual(['key-1','key-1','key-1']);
}));
it('keeps the Idempotency-Key when the first save gets a 409, and replays it on the retry',()=>withDistinctUuids(async()=>{
 let posts=0;
 retainerEventsCall.mockImplementation(a=>{
  if(!a.body)return Promise.resolve(data);
  posts+=1;
  return Promise.resolve(posts===1?{status:409,message:'Still in progress'}:{status:200,message:'Recorded'});
 });
 draw();await fill();
 const writes=()=>retainerEventsCall.mock.calls.filter(([a])=>a.body).map(([a])=>a.key);
 const submit=()=>{fireEvent.click(screen.getByRole('button',{name:'Review event'}));fireEvent.click(screen.getByRole('button',{name:'Confirm record event'}));};
 submit();
 expect(await screen.findByText('Still in progress')).toBeVisible();
 submit();
 expect(await screen.findByText('Recorded')).toBeVisible();
 expect(writes()).toEqual(['key-1','key-1']);
}));
it('keeps the 409 key of one body when another body of the same retainer fails, and replays it for the original',()=>withDistinctUuids(async()=>{
 let posts=0;
 retainerEventsCall.mockImplementation(a=>{
  if(!a.body)return Promise.resolve(data);
  posts+=1;
  if(posts===1)return Promise.resolve({status:409,message:'Still in progress'});
  if(posts===2)return Promise.resolve({status:422,message:'Amount rejected'});
  return Promise.resolve({status:200,message:'Recorded'});
 });
 draw();await fill();
 const writes=()=>retainerEventsCall.mock.calls.filter(([a])=>a.body).map(([a])=>a.key);
 const submit=()=>{fireEvent.click(screen.getByRole('button',{name:'Review event'}));fireEvent.click(screen.getByRole('button',{name:'Confirm record event'}));};
 submit();
 expect(await screen.findByText('Still in progress')).toBeVisible();
 fireEvent.change(screen.getByLabelText('Amount'),{target:{value:'31'}});
 submit();
 expect(await screen.findByText('Amount rejected')).toBeVisible();
 fireEvent.change(screen.getByLabelText('Amount'),{target:{value:'30'}});
 submit();
 expect(await screen.findByText('Recorded')).toBeVisible();
 expect(writes()).toEqual(['key-1','key-2','key-1']);
}));
it('sends keys A, B, A for a $30 refund that gets a 409, an edit to $31 that gets a 422, and the original $30 again',()=>withDistinctUuids(async()=>{
 const statuses=[409,422,200];let posts=0;
 retainerEventsCall.mockImplementation(a=>{
  if(!a.body)return Promise.resolve(data);
  const status=statuses[posts++];
  return Promise.resolve({status,message:status===200?'Recorded':`Status ${status}`});
 });
 draw();await fill();
 const writes=()=>retainerEventsCall.mock.calls.filter(([a])=>a.body).map(([a])=>a.key);
 const submit=()=>{fireEvent.click(screen.getByRole('button',{name:'Review event'}));fireEvent.click(screen.getByRole('button',{name:'Confirm record event'}));};
 submit();
 expect(await screen.findByText('Status 409')).toBeVisible();
 fireEvent.change(screen.getByLabelText('Amount'),{target:{value:'31'}});
 submit();
 expect(await screen.findByText('Status 422')).toBeVisible();
 fireEvent.change(screen.getByLabelText('Amount'),{target:{value:'30'}});
 submit();
 expect(await screen.findByText('Recorded')).toBeVisible();
 expect(writes()).toEqual(['key-1','key-2','key-1']);
}));
it('keeps the $30 key after a $31 unconfirmed warning is dismissed with Start a new event',()=>withDistinctUuids(async()=>{
 const results=[{status:409,message:'Still in progress'},{status:500,message:'Not confirmed',unconfirmed:true},{status:200,message:'Recorded'}];let posts=0;
 retainerEventsCall.mockImplementation(a=>Promise.resolve(a.body?results[posts++]:data));
 draw();await fill();
 const writes=()=>retainerEventsCall.mock.calls.filter(([a])=>a.body).map(([a])=>a.key);
 const submit=()=>{fireEvent.click(screen.getByRole('button',{name:'Review event'}));fireEvent.click(screen.getByRole('button',{name:'Confirm record event'}));};
 submit();
 expect(await screen.findByText('Still in progress')).toBeVisible();
 fireEvent.change(screen.getByLabelText('Amount'),{target:{value:'31'}});
 submit();
 fireEvent.click(await screen.findByRole('button',{name:'Start a new event'}));
 await fill();
 submit();
 expect(await screen.findByText('Recorded')).toBeVisible();
 expect(writes()).toEqual(['key-1','key-2','key-1']);
}));
it('treats 30 and 30.00 as one refund: identical payload and the same key',()=>withDistinctUuids(async()=>{
 let posts=0;
 retainerEventsCall.mockImplementation(a=>{
  if(!a.body)return Promise.resolve(data);
  return Promise.resolve(posts++===0?{status:409,message:'Still in progress'}:{status:200,message:'Recorded'});
 });
 draw();await fill();
 const submit=()=>{fireEvent.click(screen.getByRole('button',{name:'Review event'}));fireEvent.click(screen.getByRole('button',{name:'Confirm record event'}));};
 submit();
 expect(await screen.findByText('Still in progress')).toBeVisible();
 fireEvent.change(screen.getByLabelText('Amount'),{target:{value:'30.00'}});
 submit();
 expect(await screen.findByText('Recorded')).toBeVisible();
 const [first,second]=retainerEventsCall.mock.calls.filter(([a])=>a.body).map(([a])=>a);
 expect(second.body).toEqual(first.body);
 expect(first.body.amount).toBe('30.00');
 expect(second.key).toBe(first.key);
}));
it('replays the key for the same body after the tab remounts while the POST is still pending',()=>withDistinctUuids(async()=>{
 const memory={current:{}};
 retainerEventsCall.mockImplementation(a=>a.body?new Promise(()=>{}):Promise.resolve(data));
 const first=draw({memory});await fill();
 fireEvent.click(screen.getByRole('button',{name:'Review event'}));fireEvent.click(screen.getByRole('button',{name:'Confirm record event'}));
 await waitFor(()=>expect(retainerEventsCall.mock.calls.filter(([a])=>a.body)).toHaveLength(1));
 first.unmount();
 draw({memory});await fill();
 fireEvent.click(screen.getByRole('button',{name:'Review event'}));fireEvent.click(screen.getByRole('button',{name:'Confirm record event'}));
 await waitFor(()=>expect(retainerEventsCall.mock.calls.filter(([a])=>a.body)).toHaveLength(2));
 const keys=retainerEventsCall.mock.calls.filter(([a])=>a.body).map(([a])=>a.key);
 expect(keys).toEqual(['key-1','key-1']);
}));
it('does not restore a warning when the retry of the same attempt succeeded before the original POST returned an unconfirmed 500',()=>withDistinctUuids(async()=>{
 const memory={current:{}};const finish=[];
 retainerEventsCall.mockImplementation(a=>a.body?new Promise(resolve=>{finish.push(resolve);}):Promise.resolve(data));
 const first=draw({memory});await fill();
 const submit=()=>{fireEvent.click(screen.getByRole('button',{name:'Review event'}));fireEvent.click(screen.getByRole('button',{name:'Confirm record event'}));};
 submit();
 await waitFor(()=>expect(finish).toHaveLength(1));
 first.unmount();
 const second=draw({memory});await fill();
 submit();
 await waitFor(()=>expect(finish).toHaveLength(2));
 await act(async()=>finish[1]({status:200,message:'Recorded'}));
 expect(await screen.findByText('Recorded')).toBeVisible();
 await act(async()=>finish[0]({status:500,message:'Not confirmed',unconfirmed:true}));
 expect(screen.queryByText(/Saving could not be confirmed/)).not.toBeInTheDocument();
 expect(memory.current.unresolved).toBeUndefined();
 expect(memory.current.attempts).toBeUndefined();
 second.unmount();
 draw({memory});
 await screen.findByText('Available credit: $80.00');
 expect(screen.queryByText(/Saving could not be confirmed/)).not.toBeInTheDocument();
 const keys=retainerEventsCall.mock.calls.filter(([a])=>a.body).map(([a])=>a.key);
 expect(keys).toEqual(['key-1','key-1']);
}));
it('replays the key when a refund is edited to an increase adjustment and back, since the POST body is identical',()=>withDistinctUuids(async()=>{
 let posts=0;
 retainerEventsCall.mockImplementation(a=>{
  if(!a.body)return Promise.resolve(data);
  posts+=1;
  return Promise.resolve(posts===1?{status:409,message:'Still in progress'}:{status:200,message:'Recorded'});
 });
 draw();await fill();
 const writes=()=>retainerEventsCall.mock.calls.filter(([a])=>a.body).map(([a])=>a);
 const submit=()=>{fireEvent.click(screen.getByRole('button',{name:'Review event'}));fireEvent.click(screen.getByRole('button',{name:'Confirm record event'}));};
 submit();
 expect(await screen.findByText('Still in progress')).toBeVisible();
 // The closed menu's listbox stays mounted through its exit transition and is labelled "Event type" too, so the field is found by its combobox role.
 const eventType=()=>screen.getByRole('combobox',{name:/^Event type/});
 fireEvent.mouseDown(eventType());fireEvent.click(screen.getByRole('option',{name:'Adjustment'}));
 fireEvent.mouseDown(screen.getByLabelText('Direction'));fireEvent.click(screen.getByRole('option',{name:'Increase credit'}));
 fireEvent.mouseDown(eventType());fireEvent.click(screen.getByRole('option',{name:'Refund to client'}));
 submit();
 expect(await screen.findByText('Recorded')).toBeVisible();
 const [first,second]=writes();
 expect(second.body).toEqual(first.body);
 expect(second.key).toBe(first.key);
}));
it('keeps the selected retainer and the success message when the profile reload remounts the tab',async()=>{
 const memory={current:{}};
 const rows=[{retainer_id:7,display_name:'Funds'},{retainer_id:8,display_name:'Second'}];
 const view=()=><context.Provider value={{loggedInUser:{accountID:1,userID:2,accessLevel:'admin'}}}><RetainerEvents rows={rows} memory={memory} onChanged={jest.fn()}/></context.Provider>;
 const first=render(view());
 await screen.findByText('Available credit: $80.00');
 fireEvent.mouseDown(screen.getByLabelText('Retainer'));fireEvent.click(screen.getByRole('option',{name:'#8 Second'}));
 await fill();
 fireEvent.click(screen.getByRole('button',{name:'Review event'}));fireEvent.click(screen.getByRole('button',{name:'Confirm record event'}));
 expect(await screen.findByText('Recorded')).toBeVisible();
 first.unmount();
 retainerEventsCall.mockClear();
 render(view());
 expect(screen.getByText('Recorded')).toBeVisible();
 expect(screen.getByLabelText('Retainer')).toHaveTextContent('#8 Second');
 await waitFor(()=>expect(retainerEventsCall).toHaveBeenLastCalledWith(expect.objectContaining({retainerID:8})));
});
it('after a failed write and a failed verification read it clears the stale history, offers only the history Retry, and keeps the draft and key',async()=>{
 let posts=0,failReads=false;
 retainerEventsCall.mockImplementation(a=>{
  if(a.body){posts+=1;return Promise.resolve(posts===1?{status:500,message:'Unable to complete the request. Please retry.',unconfirmed:true}:{status:200,message:'Recorded'});}
  return Promise.resolve(failReads?{status:500,message:'History down',unconfirmed:true}:data);
 });
 draw();await fill();
 const writes=()=>retainerEventsCall.mock.calls.filter(([a])=>a.body).map(([a])=>a.key);
 const reads=()=>retainerEventsCall.mock.calls.filter(([a])=>!a.body);
 failReads=true;
 fireEvent.click(screen.getByRole('button',{name:'Review event'}));fireEvent.click(screen.getByRole('button',{name:'Confirm record event'}));
 // The warning (a status of its own) and the history error are separate alerts, found by their text.
 const warning=await screen.findByText(/Saving could not be confirmed.*The event may have been recorded/);
 expect(warning).not.toHaveTextContent(/retry\./i);
 expect(warning).toHaveTextContent(/Retry and inspect it before trying again/);
 // Stale balance, history and the submit path are gone; the history Retry is offered.
 expect(await screen.findByText(/History down/)).toBeVisible();
 expect(reads()).toHaveLength(2);
 expect(screen.queryByText('Available credit: $80.00')).not.toBeInTheDocument();
 expect(screen.queryByText('Opening correction')).not.toBeInTheDocument();
 expect(screen.queryByRole('button',{name:'Review event'})).not.toBeInTheDocument();
 expect(screen.queryByRole('button',{name:'Confirm record event'})).not.toBeInTheDocument();

 // A failed Retry keeps it that way.
 fireEvent.click(screen.getByRole('button',{name:'Retry'}));
 await waitFor(()=>expect(reads()).toHaveLength(3));
 expect(await screen.findByText(/History down/)).toBeVisible();
 expect(screen.queryByRole('button',{name:'Review event'})).not.toBeInTheDocument();
 expect(posts).toBe(1);

 // Once the history reads, the warning tells the user to inspect the refreshed events, and a retry replays the same key.
 failReads=false;
 fireEvent.click(screen.getByRole('button',{name:'Retry'}));
 await waitFor(()=>expect(reads()).toHaveLength(4));
 await screen.findByText('Available credit: $80.00');
 expect(screen.getByText(/Saving could not be confirmed/)).toHaveTextContent(/inspect the events below before submitting again/);
 expect(screen.getByText(/Saving could not be confirmed/)).not.toHaveTextContent(/Retry/);
 expect(screen.getByLabelText('Amount')).toHaveValue('30');
 expect(screen.getByLabelText(/^Reason/)).toHaveValue('Client refund');
 fireEvent.click(screen.getByRole('button',{name:'Review event'}));fireEvent.click(screen.getByRole('button',{name:'Confirm record event'}));
 expect(await screen.findByText('Recorded')).toBeVisible();
 expect(writes()).toHaveLength(2);
 expect(writes()[1]).toBe(writes()[0]);
});
it('keeps the selection and message when onChanged unmounts the tab in the same batch as the save',async()=>{
 const {useRef,useState}=require('react');
 const rows=[{retainer_id:7,display_name:'Funds'},{retainer_id:8,display_name:'Second'}];
 const seen=[];
 function Profile(){
  const memory=useRef({});const [loading,setLoading]=useState(false);
  // The reload: the tab is replaced by a loading state at once, then comes back.
  const onChanged=()=>{seen.push({...memory.current});setLoading(true);setTimeout(()=>setLoading(false),0);};
  return loading?<div>Loading profile</div>:<RetainerEvents rows={rows} memory={memory} onChanged={onChanged}/>;
 }
 render(<context.Provider value={{loggedInUser:{accountID:1,userID:2,accessLevel:'admin'}}}><Profile/></context.Provider>);
 await screen.findByText('Available credit: $80.00');
 fireEvent.mouseDown(screen.getByLabelText('Retainer'));fireEvent.click(screen.getByRole('option',{name:'#8 Second'}));
 await fill();
 fireEvent.click(screen.getByRole('button',{name:'Review event'}));fireEvent.click(screen.getByRole('button',{name:'Confirm record event'}));
 await waitFor(()=>expect(seen).toHaveLength(1));
 // Already stored when onChanged ran, whatever React had rendered by then.
 expect(seen[0]).toEqual({selected:8,success:'Recorded'});
 await waitFor(()=>expect(screen.queryByText('Loading profile')).not.toBeInTheDocument());
 expect(screen.getByText('Recorded')).toBeVisible();
 // The menu that picked #8 may still be mounted (and labelled "Retainer" too), so the field is found by its combobox role.
 expect(screen.getByRole('combobox',{name:/^Retainer/})).toHaveTextContent('#8 Second');
});
it.each([false,true])('restores an unresolved refund after switching retainers (save the other retainer and remount: %s)',async saveOther=>{
 const original=window.crypto.randomUUID;let uuids=0;
 // A different value on every call, so a regenerated key shows up as a different key.
 Object.defineProperty(window.crypto,'randomUUID',{configurable:true,value:()=>`key-${++uuids}`});
 try{
  let posts=0;
  retainerEventsCall.mockImplementation(a=>{
   if(!a.body)return Promise.resolve(data);
   posts+=1;
   return Promise.resolve(posts===1?{status:500,message:'The server did not confirm the request.',unconfirmed:true}:{status:200,message:'Recorded'});
  });
  const options={rows:[{retainer_id:7,display_name:'Funds'},{retainer_id:8,display_name:'Second'}],memory:{current:{}},onChanged:jest.fn()};
  const first=draw(options);
  await fill();
  const writes=()=>retainerEventsCall.mock.calls.filter(([a])=>a.body).map(([a])=>a.key);
  fireEvent.click(screen.getByRole('button',{name:'Review event'}));fireEvent.click(screen.getByRole('button',{name:'Confirm record event'}));
  expect(await screen.findByText(/Saving could not be confirmed/)).toBeVisible();

  // Another retainer has neither the warning nor the draft.
  fireEvent.mouseDown(screen.getByRole('combobox',{name:/Retainer/}));fireEvent.click(screen.getByRole('option',{name:'#8 Second'}));
  await waitFor(()=>expect(retainerEventsCall).toHaveBeenLastCalledWith(expect.objectContaining({retainerID:8})));
  await screen.findByText('Available credit: $80.00');
  expect(screen.queryByText(/Saving could not be confirmed/)).not.toBeInTheDocument();
  expect(screen.getByLabelText('Amount')).toHaveValue('');

  if(saveOther){
   await fill();
   fireEvent.click(screen.getByRole('button',{name:'Review event'}));
   fireEvent.click(screen.getByRole('button',{name:'Confirm record event'}));
   await waitFor(()=>expect(options.onChanged).toHaveBeenCalledTimes(1));
   first.unmount();
   draw(options);
   expect(screen.getByRole('combobox',{name:/Retainer/})).toHaveTextContent('#8 Second');
   expect(await screen.findByText('Recorded')).toBeVisible();
  }

  // Back on the first one the warning and the draft are still there, and submitting replays the key.
  fireEvent.mouseDown(screen.getByRole('combobox',{name:/Retainer/}));fireEvent.click(screen.getByRole('option',{name:'#7 Funds'}));
  await waitFor(()=>expect(retainerEventsCall).toHaveBeenLastCalledWith(expect.objectContaining({retainerID:7})));
  await screen.findByText('Available credit: $80.00');
  expect(screen.getByText(/Saving could not be confirmed/)).toHaveTextContent(/inspect the events below before submitting again/);
  expect(screen.getByLabelText('Amount')).toHaveValue('30');
  fireEvent.click(screen.getByRole('button',{name:'Review event'}));fireEvent.click(screen.getByRole('button',{name:'Confirm record event'}));
  expect(await screen.findByText('Recorded')).toBeVisible();
  await waitFor(()=>expect(options.onChanged).toHaveBeenCalledTimes(saveOther?2:1));
  const refunds=retainerEventsCall.mock.calls.map(([call])=>call).filter(call=>call.body && call.retainerID===7);
  expect(refunds).toHaveLength(2);
  expect(refunds[1]).toEqual(refunds[0]);
  expect(writes()).toEqual(saveOther?['key-1','key-2','key-1']:['key-1','key-1']);
 }finally{Object.defineProperty(window.crypto,'randomUUID',{configurable:true,value:original});}
});
it('a save still pending when the profile switches business neither shows its message nor reads its history in the new business',async()=>{
 let finish;
 retainerEventsCall.mockImplementation(a=>a.body?new Promise(resolve=>{finish=resolve;}):Promise.resolve(data));
 const memoryA={scope:'1:1',current:{}},memoryB={scope:'1:2',current:{}};
 const onChangedA=jest.fn();
 const view=(rows,memory,onChanged)=><context.Provider value={{loggedInUser:{accountID:1,userID:2,accessLevel:'admin'}}}><RetainerEvents rows={rows} memory={memory} onChanged={onChanged}/></context.Provider>;
 const {rerender}=render(view([{retainer_id:7,display_name:'Funds'}],memoryA,onChangedA));
 await fill();
 fireEvent.click(screen.getByRole('button',{name:'Review event'}));fireEvent.click(screen.getByRole('button',{name:'Confirm record event'}));
 // The save has not answered when the other business is shown.
 rerender(view([{retainer_id:9,display_name:'Other business'}],memoryB,jest.fn()));
 await waitFor(()=>expect(retainerEventsCall).toHaveBeenLastCalledWith(expect.objectContaining({retainerID:9})));
 await screen.findByText('Available credit: $80.00');
 retainerEventsCall.mockClear();
 await act(async()=>finish({status:200,message:'Recorded'}));
 expect(screen.queryByText('Recorded')).not.toBeInTheDocument();
 expect(retainerEventsCall.mock.calls.filter(([a])=>a.retainerID===7)).toHaveLength(0);
 expect(memoryB.current).toEqual({});
 expect(memoryA.current).toEqual({selected:7,success:'Recorded'});
 // The page, not this tab, decides whether the reload still applies to what it shows.
 expect(onChangedA).toHaveBeenCalledTimes(1);
});
it('ignores a remembered retainer that is not one of this business’s retainers',async()=>{
 draw({memory:{scope:'1:2',current:{selected:99}}});
 await screen.findByText('Available credit: $80.00');
 expect(retainerEventsCall.mock.calls.every(([a])=>a.retainerID===7)).toBe(true);
 expect(screen.getByLabelText('Retainer')).toHaveTextContent('#7 Funds');
});
it('shows the named actor and local recording time in retainer history',async()=>{
 draw();
 expect(await screen.findByText('Ada Admin')).toBeVisible();
 expect(screen.getByRole('cell',{name:'— / —'})).toBeVisible();
 expect(screen.queryByText(/User 2/)).not.toBeInTheDocument();
 expect(screen.getByTitle('September 25, 2026 05:00 AM')).toHaveTextContent('Sep 25, 2026');
});
