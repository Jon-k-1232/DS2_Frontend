import { EmptyState, LoadError, SectionSkeleton } from '../../../Components/Design/AsyncState';
import ActorName from '../../../Components/Workspace/ActorName';
import React, {useCallback,useContext,useEffect,useMemo,useRef,useState} from 'react';
import {Alert,LinearProgress,Button,Stack,TextField,MenuItem,Typography,Table,TableHead,TableRow,TableCell,TableBody} from '@mui/material';
import {context} from '../../../App';
import {retainerEventsCall} from '../../../Services/ApiCalls/LedgerReviewCalls';
import {formatDate,formatMoney,TimestampText} from '../../../Components/Design/gridFormatters';
import ConfirmDialog from '../../../Components/Dialogs/ConfirmDialog';
// The same text the Retainer picker shows, so the confirmation names the retainer the user chose.
const retainerLabel=r=>r ? `#${r.retainer_id} ${r.display_name || r.type_of_hold || ''}`.trim() : '';
const localDate=()=>{const d=new Date();d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,10);};
// `memory` is an object ({current}) the profile page makes for each client and business: a save reloads the profile,
// which remounts this tab, so the selected retainer and the success message are kept there and restored on the next
// mount. A save writes to the object it started with, so a late answer never lands in another business's memory.
// `readEvents(retainerId, options)` is the history read the retainer grid shares: the grid row and this panel show the
// `available` of the same response, and a failed read leaves the last confirmed value in place. Without it (this panel
// on its own) the panel reads directly.
// `confirmed` is the last confirmed events response of each retainer, kept by whoever supplies `readEvents`: the panel shows
// that response (so a later refresh of the grid is also what the panel and the refund preview use) instead of its own copy.
// `readErrors` is the reason a retainer's history could not be read while none is confirmed. It comes from the same per-retainer
// state as `confirmed`, so a newer successful read (the grid's, after a profile reload) clears an earlier error here too.
export default function RetainerEvents({rows=[],onChanged,memory,readEvents:sharedRead,confirmed,readErrors}) {
 const {accountID,userID,accessLevel}=useContext(context).loggedInUser;
 const admin=['admin','super admin'].includes((accessLevel || '').toLowerCase());
 const roots=useMemo(()=>rows.filter(r=>!r.parent_retainer_id),[rows]);
 const hasRoot=id=>roots.some(r=>String(r.retainer_id)===String(id));
 // A remembered retainer is used only if it is one of this business's retainers.
 const [selected,setSelected]=useState(()=>hasRoot(memory?.current?.selected) ? memory.current.selected : roots[0]?.retainer_id || '');
 const selectedRoot=roots.find(r=>String(r.retainer_id)===String(selected));
 const [localData,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState(memory?.current?.success || ''),[confirm,setConfirm]=useState(false);
 const selectedRef=useRef(selected),memoryRef=useRef(memory),mounted=useRef(true);
 const sharedReadRef=useRef(sharedRead);
 selectedRef.current=selected;memoryRef.current=memory;sharedReadRef.current=sharedRead;
 // A history read, shared with the grid even when this panel no longer shows the retainer.
 // `fresh` never reuses a read already running; `invalidate` (verification after a save) blanks the grid's balance until
 // the read succeeds; `reload` says the profile reloads next and need not read this retainer again.
 const readEvents=useCallback((id,options={})=>sharedReadRef.current ? sharedReadRef.current(id,options) : retainerEventsCall({accountID,userID,retainerID:id}),[accountID,userID]);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 // Per retainer, so an unresolved save stays with the retainer it was made for: the draft, the warning that it may have
 // been recorded (set when a save got no answer or a server error), and its Idempotency-Key (one per attempt at the
 // same event; a retry of an unconfirmed save replays it).
 const blankForm=useRef({kind:'refund',direction:'decrease',amount:'',date:localDate(),method:'',reference:'',reason:''});
 const [forms,setForms]=useState({});
 const localMemory=useRef({});
 const profileMemory=memory || localMemory;
 const unresolved=profileMemory.current?.unresolved?.[selected];
 const form=unresolved?.draft || forms[selected] || blankForm.current;
 // Attempts are kept per retainer and per request body, so resolving one event never drops the key of another.
 // The POST body is built from a draft: a refund's direction is always decrease and the validated amount is written
 // canonically (30 and 30.00 are the same event). The attempt key is derived from this same body.
 const toBody=d=>({...d,direction:d.kind==='refund'?'decrease':d.direction,amount:Number(d.amount).toFixed(2)});
 const bodyKey=d=>{const b=toBody(d);return JSON.stringify([b.kind,b.direction,b.amount,b.date,b.method,b.reference,b.reason]);};
 // Only the attempt of the given body goes; other bodies of the retainer keep their keys.
 // A response clears or restores an attempt only while the stored key for that retainer and body is still the key it was sent with.
 const storedKey=(id,bodyId)=>profileMemory.current?.attempts?.[id]?.[bodyId];
 const forgetAttempt=(id,key,sentKey)=>{
  const mem=profileMemory.current;
  if(sentKey && mem?.attempts?.[id]?.[key]!==sentKey)return;
  if(mem?.attempts?.[id]){
   delete mem.attempts[id][key];
   if(!Object.keys(mem.attempts[id]).length)delete mem.attempts[id];
   if(!Object.keys(mem.attempts).length)delete mem.attempts;
  }
  if(mem?.unresolved?.[id] && bodyKey(mem.unresolved[id].draft)===key)delete mem.unresolved[id];
 };
 // Written before a reload can unmount this tab. Async handlers retain their original profile's memory.
 const remember=patch=>{profileMemory.current={...profileMemory.current,...patch};};
 const pick=value=>{remember({selected:value});setSelected(value);};
 // Another client or business: nothing of the previous one carries over.
 const firstMemory=useRef(true);
 useEffect(()=>{
  if(firstMemory.current){firstMemory.current=false;return;}
  setForms({});setSuccess(memory?.current?.success || '');setSelected(hasRoot(memory?.current?.selected) ? memory.current.selected : roots[0]?.retainer_id || '');
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[memory]);
 const [refreshing,setRefreshing]=useState(false);
 const [localError,setReadError]=useState(''),[attempt,setAttempt]=useState(0);
 // With a shared read the balance and the read error both come from the shared per-retainer state (an error is only kept while
 // no response is confirmed, so they never disagree); without one the panel keeps its own.
 const data=sharedRead ? confirmed?.[selected] || null : localData;
 const readError=sharedRead ? readErrors?.[selected] || '' : localError;
 useEffect(()=>{
  if(!roots.some(r=>String(r.retainer_id)===String(selected))){const next=roots[0]?.retainer_id || '';if(next!==selected)setSelected(next);}
 },[roots,selected]);
 useEffect(()=>{let current=true;setData(null);setConfirm(false);setError('');setReadError('');
  if(selected){
   const read=readEvents(selected,{clearError:true});
   // A shared read records its result in the shared state; only the panel's own read is kept here.
   if(!sharedReadRef.current)read.then(r=>{if(!current)return;if(r.status===200)setData(r);else setReadError(r.message);});
  }
  return()=>{current=false;};
 },[selected,accountID,userID,attempt,readEvents]);
 const change=(field,value)=>{
  setForms(fs=>({...fs,[selected]:{...form,[field]:value}}));
  setConfirm(false);remember({success:''});setSuccess('');
 };
 const startNewEvent=()=>{
  if(unresolved)forgetAttempt(selected,bodyKey(unresolved.draft));
  setForms(fs=>({...fs,[selected]:{...blankForm.current,date:localDate()}}));
  setConfirm(false);setSuccess('');remember({success:''});
 };
 const draftLocked=busy || Boolean(unresolved);
 const amountValid=/^\d+(\.\d{1,2})?$/.test(form.amount) && Number(form.amount)>0 && Number(form.amount)<=99999999.99;
 const after=data && amountValid ? Math.round((Number(data.available)+(form.kind==='adjustment' && form.direction==='increase' ? 1:-1)*Number(form.amount))*100)/100 : null;
 const valid=data && amountValid && after>=0 && after<=99999999.99 && form.date && form.reason.trim() && (form.kind!=='refund' || (form.method.trim() && form.reference.trim()));
 // What the warning says to do depends on whether the history can be read now, so it is built when rendered.
 const warningText=w=>`Saving could not be confirmed${w.reason?` (${w.reason})`:''}. The event may have been recorded. ${data?'The event history was refreshed; inspect the events below before submitting again.':readError?'Reload the event history with Retry and inspect it before trying again; nothing can be saved until it loads.':'The event history is loading; inspect it before trying again.'}`;
 const submit=async()=>{if(busy || !valid)return;
  // This save belongs to the retainer and the profile memory it started in.
  const retainer=selected,scope=memory,draft=form;
  const live=()=>mounted.current && memoryRef.current===scope;
  // The history read goes through the read this save started with, so it lands in this save's profile memory even after
  // this panel has unmounted or another business is shown. Without a shared read there is no cache to refresh.
  const readHistory=options=>sharedRead ? sharedRead(retainer,{fresh:true,invalidate:true,...options}) : retainerEventsCall({accountID,userID,retainerID:retainer});
  setBusy(true);setError('');
  // A 409 keeps the key it was sent with; it is replayed only for the same request body (another event gets a fresh key).
  // The body is built once, so retry matching compares what is actually sent (a refund's direction is always decrease).
  const body=toBody(draft);
  const attemptId=bodyKey(body);
  // The key is stored before the POST, so a tab that remounts while the POST is pending replays it for the same body.
  let key=storedKey(retainer,attemptId);
  if(!key){
   // An unresolved draft outlives the business visit that holds the attempts (the client keeps it while the business
   // changes), so a retry of the same body replays the key it was first sent with: the first save may have posted.
   const open=profileMemory.current?.unresolved?.[retainer];
   key=open && bodyKey(open.draft)===attemptId ? open.key : window.crypto.randomUUID();
   if(!profileMemory.current?.attempts)remember({attempts:{}});
   profileMemory.current.attempts[retainer]={...profileMemory.current.attempts[retainer],[attemptId]:key};
  }
  const r=await retainerEventsCall({accountID,userID,retainerID:retainer,key,body});
  if(r.status!==200 && r.unconfirmed){
   // No answer or a server error: the event may be saved. Read the history again and say so before any retry.
   // The server's generic "Please retry" would contradict the warning.
   const reason=String(r.message||'').replace(/\s*please retry\.?$/i,'').replace(/\.$/,'');
   // The same attempt may already have resolved (a retry that succeeded): then there is nothing to warn about.
   if(storedKey(retainer,attemptId)!==key)return setBusy(false);
   if(!profileMemory.current?.unresolved)remember({unresolved:{}});
   profileMemory.current.unresolved[retainer]={draft,key,reason};
   // The balance cached before this save is stale whether or not this panel is still shown. It is blanked now, in the memory
   // the save belongs to, so a panel shown later has no balance (and offers no new event, which would discard this key)
   // until a read that started after the save succeeds.
   const verification=sharedRead || live() ? readHistory() : null;
   if(live()){
    setConfirm(false);setData(null);
    const h=await verification;
    if(live() && selectedRef.current===retainer){
     if(h.status===200){setData(h);setReadError('');}
     else{
      // Neither the write nor the read is known: the balance and history on screen are stale, so nothing is offered until
      // a read succeeds. The draft and its key are kept for that retry (the form is hidden, not reset).
      setData(null);setReadError(`The event history could not be refreshed. ${h.message}`);
     }
    }
   }
  }else if(r.status!==200){
   // 409: the key is already known to the server (conflict, or the first attempt is still in progress), so an
   // unresolved attempt keeps it and a retry replays it instead of sending a fresh key.
   if(r.status!==409)forgetAttempt(retainer,attemptId,key);
   if(live()){setForms(fs=>({...fs,[retainer]:draft}));setError(r.message);setConfirm(false);}
  }else{
   forgetAttempt(retainer,attemptId,key);
   // Kept before onChanged below: the reload it starts remounts this tab.
   remember({selected:retainer,success:r.message});
   if(live()){
    setForms(fs=>({...fs,[retainer]:{...draft,amount:'',reason:'',reference:''}}));
    setSuccess(r.message);setConfirm(false);
    setRefreshing(true);
    const h=await readHistory({reload:true});setRefreshing(false);
    if(live() && selectedRef.current===retainer){if(h.status===200){setData(h);setReadError('');}else {setData(null);setReadError(`Event saved. ${h.message}`);}}
   }
   // The page reloads only if it is still on the profile this save was made for.
   if(onChanged)onChanged();
  }setBusy(false);
 };
 if(!roots.length)return <EmptyState title='Record a retainer receipt before refunding or adjusting available credit.' />;
 return <Stack spacing={2}>
  <Typography variant='h6'>Refund or adjust a retainer</Typography>
  {error && <Alert severity='error'>{error}</Alert>}{unresolved && <Alert severity='warning'>{warningText(unresolved)}
   {admin && data && <Button disabled={busy} onClick={startNewEvent}>Start a new event</Button>}
  </Alert>}{success && <Alert severity='success'>{success}</Alert>}
  <TextField select size='small' label='Retainer' value={selected} disabled={busy} onChange={e=>pick(e.target.value)}>{roots.map(r=><MenuItem key={r.retainer_id} value={r.retainer_id}>{retainerLabel(r)}</MenuItem>)}</TextField>
  {readError ? <LoadError message={readError} onRetry={()=>setAttempt(n=>n+1)} /> : !data && <SectionSkeleton label="Loading retainer events" />}
  {data && <>
   <Typography>Available credit: {formatMoney(data.available)}</Typography>
   {data.lockedInvoice && <Alert severity='info'>Original records are locked to {data.lockedInvoice}. This records new activity on the next statement.</Alert>}
   {!admin && <Alert severity='info'>Only admins may refund or adjust retainers.</Alert>}
   {admin && <>
   <TextField select size='small' label='Event type' value={form.kind} disabled={draftLocked} onChange={e=>change('kind',e.target.value)}><MenuItem value='refund'>Refund to client</MenuItem><MenuItem value='adjustment'>Adjustment</MenuItem></TextField>
   {form.kind==='adjustment' && <TextField select size='small' label='Direction' value={form.direction} disabled={draftLocked} onChange={e=>change('direction',e.target.value)}><MenuItem value='increase'>Increase credit</MenuItem><MenuItem value='decrease'>Decrease credit</MenuItem></TextField>}
   <TextField size='small' label='Amount' value={form.amount} disabled={draftLocked} error={!!form.amount && !amountValid} helperText={form.amount && !amountValid ? 'Enter a positive amount with at most two decimal places, up to $99,999,999.99.' : ''} onChange={e=>change('amount',e.target.value)} inputProps={{inputMode:'decimal'}} />
   <TextField size='small' label='Date' type='date' value={form.date} disabled={draftLocked} onChange={e=>change('date',e.target.value)} InputLabelProps={{shrink:true}} />
   <TextField size='small' label='Method' required={form.kind==='refund'} value={form.method} disabled={draftLocked} inputProps={{maxLength:50}} onChange={e=>change('method',e.target.value)} />
   <TextField size='small' label='Reference' required={form.kind==='refund'} value={form.reference} disabled={draftLocked} inputProps={{maxLength:100}} onChange={e=>change('reference',e.target.value)} />
   <TextField size='small' label='Reason' required multiline value={form.reason} disabled={draftLocked} inputProps={{maxLength:2000}} onChange={e=>change('reason',e.target.value)} />
   <Typography>{after===null ? 'Enter a valid amount to preview available credit.' : `Available after event: ${formatMoney(after)}. Invoice debt is unchanged.`}</Typography>
   {after<0 && <Alert severity='error'>The amount exceeds available credit. Funds already applied cannot be removed.</Alert>}
   <Button variant='contained' sx={{alignSelf:'flex-end'}} disabled={!valid || busy} onClick={()=>setConfirm(true)}>Review event</Button>
   {confirm && valid && <ConfirmDialog
    title='Record retainer event'
    description={`Confirm ${form.kind} of ${formatMoney(form.amount)} on retainer ${retainerLabel(selectedRoot)}. Availability changes from ${formatMoney(data.available)} to ${formatMoney(after)}. Saved events cannot be edited.`}
    confirmLabel='Confirm record event'
    confirmColor='primary'
    busy={busy}
    onCancel={()=>setConfirm(false)}
    onConfirm={submit}
   />}
   </>}
   <Typography variant='h6'>Retainer event history</Typography>
   {refreshing && <LinearProgress aria-label='Refreshing retainer events' />}
   {!data.events.length ? <EmptyState title='No retainer events recorded.' /> : <Table size='small'><TableHead><TableRow>{['Date','Event','Amount','Available before / after','Method / Reference','Reason','Recorded by / at'].map(x=><TableCell key={x}>{x}</TableCell>)}</TableRow></TableHead><TableBody>{data.events.map(e=><TableRow key={e.event_id}>
    <TableCell>{formatDate(e.event_date,{field:'event_date'})}</TableCell><TableCell>{e.kind} {e.direction}</TableCell><TableCell>{formatMoney(e.amount)}</TableCell><TableCell>{formatMoney(e.available_before)} / {formatMoney(e.available_after)}</TableCell><TableCell>{e.method || '—'} / {e.reference || '—'}</TableCell><TableCell>{e.reason}</TableCell><TableCell><ActorName id={e.actor_id} name={e.actor_name}/> / <TimestampText value={e.created_at} /></TableCell>
   </TableRow>)}</TableBody></Table>}
  </>}
 </Stack>;
}
