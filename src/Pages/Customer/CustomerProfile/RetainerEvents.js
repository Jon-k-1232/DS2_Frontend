import { EmptyState, LoadError, SectionSkeleton } from '../../../Components/Design/AsyncState';
import ActorName from '../../../Components/Workspace/ActorName';
import React, {useContext,useEffect,useMemo,useState} from 'react';
import {Alert,LinearProgress,Button,Stack,TextField,MenuItem,Typography,Table,TableHead,TableRow,TableCell,TableBody} from '@mui/material';
import {context} from '../../../App';
import {retainerEventsCall} from '../../../Services/ApiCalls/LedgerReviewCalls';
import {formatDate,formatMoney,TimestampText} from '../../../Components/Design/gridFormatters';
import ConfirmDialog from '../../../Components/Dialogs/ConfirmDialog';
// The same text the Retainer picker shows, so the confirmation names the retainer the user chose.
const retainerLabel=r=>r ? `#${r.retainer_id} ${r.display_name || r.type_of_hold || ''}`.trim() : '';
const localDate=()=>{const d=new Date();d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,10);};
export default function RetainerEvents({rows=[],onChanged}) {
 const {accountID,userID,accessLevel}=useContext(context).loggedInUser;
 const admin=['admin','super admin'].includes((accessLevel || '').toLowerCase());
 const roots=useMemo(()=>rows.filter(r=>!r.parent_retainer_id),[rows]);
 const [selected,setSelected]=useState(roots[0]?.retainer_id || '');
 const selectedRoot=roots.find(r=>String(r.retainer_id)===String(selected));
 const [data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState(''),[confirm,setConfirm]=useState(false);
 const [refreshing,setRefreshing]=useState(false);
 const [readError,setReadError]=useState(''),[attempt,setAttempt]=useState(0);
 const [form,setForm]=useState({kind:'refund',direction:'decrease',amount:'',date:localDate(),method:'',reference:'',reason:''});
 useEffect(()=>{
  if(!roots.some(r=>String(r.retainer_id)===String(selected))){const next=roots[0]?.retainer_id || '';if(next!==selected)setSelected(next);}
 },[roots,selected]);
 useEffect(()=>{let current=true;setData(null);setConfirm(false);setError('');setReadError('');
  if(selected) retainerEventsCall({accountID,userID,retainerID:selected}).then(r=>{if(!current)return;if(r.status===200)setData(r);else setReadError(r.message);});
  return()=>{current=false;};
 },[selected,accountID,userID,attempt]);
 const change=(key,value)=>{setForm(f=>({...f,[key]:value}));setConfirm(false);setSuccess('');};
 const amountValid=/^\d+(\.\d{1,2})?$/.test(form.amount) && Number(form.amount)>0 && Number(form.amount)<=99999999.99;
 const after=data && amountValid ? Math.round((Number(data.available)+(form.kind==='adjustment' && form.direction==='increase' ? 1:-1)*Number(form.amount))*100)/100 : null;
 const valid=data && amountValid && after>=0 && after<=99999999.99 && form.date && form.reason.trim() && (form.kind!=='refund' || (form.method.trim() && form.reference.trim()));
 const submit=async()=>{if(busy || !valid)return;setBusy(true);setError('');
  const r=await retainerEventsCall({accountID,userID,retainerID:selected,body:{...form,direction:form.kind==='refund'?'decrease':form.direction}});
  if(r.status!==200){setError(r.message);setConfirm(false);}else{
   setSuccess(r.message);setConfirm(false);setForm(f=>({...f,amount:'',reason:'',reference:''}));
   setRefreshing(true);
   const h=await retainerEventsCall({accountID,userID,retainerID:selected});setRefreshing(false);if(h.status===200)setData(h);else {setData(null);setReadError(`Event saved. ${h.message}`);}
   if(onChanged)onChanged();
  }setBusy(false);
 };
 if(!roots.length)return <EmptyState title='Record a retainer receipt before refunding or adjusting available credit.' />;
 return <Stack spacing={2}>
  <Typography variant='h6'>Refund or adjust a retainer</Typography>
  {error && <Alert severity='error'>{error}</Alert>}{success && <Alert severity='success'>{success}</Alert>}
  <TextField select size='small' label='Retainer' value={selected} disabled={busy} onChange={e=>setSelected(e.target.value)}>{roots.map(r=><MenuItem key={r.retainer_id} value={r.retainer_id}>{retainerLabel(r)}</MenuItem>)}</TextField>
  {readError ? <LoadError message={readError} onRetry={()=>setAttempt(n=>n+1)} /> : !data && <SectionSkeleton label="Loading retainer events" />}
  {data && <>
   <Typography>Available credit: {formatMoney(data.available)}</Typography>
   {data.lockedInvoice && <Alert severity='info'>Original records are locked to {data.lockedInvoice}. This records new activity on the next statement.</Alert>}
   {!admin && <Alert severity='info'>Only admins may refund or adjust retainers.</Alert>}
   {admin && <>
   <TextField select size='small' label='Event type' value={form.kind} disabled={busy} onChange={e=>change('kind',e.target.value)}><MenuItem value='refund'>Refund to client</MenuItem><MenuItem value='adjustment'>Adjustment</MenuItem></TextField>
   {form.kind==='adjustment' && <TextField select size='small' label='Direction' value={form.direction} disabled={busy} onChange={e=>change('direction',e.target.value)}><MenuItem value='increase'>Increase credit</MenuItem><MenuItem value='decrease'>Decrease credit</MenuItem></TextField>}
   <TextField size='small' label='Amount' value={form.amount} disabled={busy} error={!!form.amount && !amountValid} helperText={form.amount && !amountValid ? 'Enter a positive amount with at most two decimal places, up to $99,999,999.99.' : ''} onChange={e=>change('amount',e.target.value)} inputProps={{inputMode:'decimal'}} />
   <TextField size='small' label='Date' type='date' value={form.date} disabled={busy} onChange={e=>change('date',e.target.value)} InputLabelProps={{shrink:true}} />
   <TextField size='small' label='Method' required={form.kind==='refund'} value={form.method} disabled={busy} inputProps={{maxLength:50}} onChange={e=>change('method',e.target.value)} />
   <TextField size='small' label='Reference' required={form.kind==='refund'} value={form.reference} disabled={busy} inputProps={{maxLength:100}} onChange={e=>change('reference',e.target.value)} />
   <TextField size='small' label='Reason' required multiline value={form.reason} disabled={busy} inputProps={{maxLength:2000}} onChange={e=>change('reason',e.target.value)} />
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
