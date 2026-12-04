import { EmptyState, LoadError, SectionSkeleton } from '../../Components/Design/AsyncState';
import CustomerPicker,{useCustomerName} from '../../Components/Lookups/CustomerPicker';
import React,{useCallback,useContext,useEffect,useRef,useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {Alert,Box,Button,CircularProgress,Dialog,DialogActions,DialogContent,DialogTitle,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,TextField,Typography} from '@mui/material';
import {context} from '../../App';
import EntityPicker from '../../Components/BillingEntities/EntityPicker';
import {entitiesCall,entityError} from '../../Services/ApiCalls/BillingEntitiesCalls';
import {receiptCall,receiptError} from '../../Services/ApiCalls/ReceiptCalls';
import {FormActions,PageHeader,SummaryCard,StatTile,StatTileGroup,formatMoney,formatDate} from '../../Components/Design';
import {PAYMENT_METHODS,methodLabel} from './paymentMethods';
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Phoenix',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const money=n=>formatMoney(Number(n || 0)/100);
const parse=value=>/^\d+(\.\d{1,2})?$/.test(String(value))?Math.round(Number(value)*100):NaN;
export function allocateOldest(obligations,received){let left=Math.max(0,received || 0);return Object.fromEntries(obligations.map(o=>{const amount=Math.min(left,o.openCents);left-=amount;return [o.obligation_id,amount?(amount/100).toFixed(2):''];}));}
export default function ReceivePaymentPage({customerData}){
 const [searchParams]=useSearchParams();
 const [form,setForm]=useState({customerId:searchParams.get('customerId') || '',entityId:searchParams.get('entityId') || null,amount:'',date:today(),method:'check',reference:'',reason:'',duplicateReason:''});
 const [state,setState]=useState(null),[lines,setLines]=useState({}),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[result,setResult]=useState(null),[confirm,setConfirm]=useState(null);
 // 'retry' after a lost connection or server failure, 'refused' after a rule refusal; cleared when the open invoices are reloaded.
 const [failure,setFailure]=useState(null),[loadError,setLoadError]=useState(''),[touched,setTouched]=useState({});
 const touch=field=>setTouched(t=>t[field]?t:{...t,[field]:true});
 const revision=useRef(0),flight=useRef(false),key=useRef(null),latest=useRef(form);latest.current=form;
 const load=useCallback(async()=>{
  const n=++revision.current;setState(null);setLines({});setError('');setFailure(null);setLoadError('');setLoading(false);
  if(!form.customerId || !form.entityId)return;
  setLoading(true);
  try{const data=await receiptCall(`/open-obligations?customerId=${form.customerId}&entityId=${form.entityId}`);if(n!==revision.current)return;setState(data);setLines(allocateOldest(data.obligations,parse(latest.current.amount)));key.current=null;}
  catch(e){if(n===revision.current)setLoadError(receiptError(e));}finally{if(n===revision.current)setLoading(false);}
 },[form.customerId,form.entityId]);
 const cancelPending=useCallback(()=>{revision.current++;},[]);
 useEffect(()=>{load();return cancelPending;},[load,cancelPending]);
 const accountId=useContext(context).loggedInUser?.accountID;
 const [entities,setEntities]=useState([]),[entitiesError,setEntitiesError]=useState(''),[entitiesAttempt,setEntitiesAttempt]=useState(0);
 // Without the businesses the client's debt elsewhere cannot be checked, so review waits for them.
 useEffect(()=>{let live=true;setEntitiesError('');entitiesCall().then(d=>{if(live)setEntities(d.entities || []);}).catch(e=>{if(live)setEntitiesError(entityError(e));});return()=>{live=false;};},[entitiesAttempt]);
 // Each choice of client, the same one again included, is a new selection; a check begun for an earlier one is discarded.
 const [pick,setPick]=useState(0),[check,setCheck]=useState({pick:null}),run=useRef(0),seen=useRef(null);
 const switchBusiness=useCallback(entityId=>{key.current=null;revision.current++;setResult(null);setState(null);setLines({});setForm(f=>({...f,entityId}));},[]);
 // The remembered business may not be where this client owes. If it has no open invoices, every other active business is
 // asked. Only a complete answer moves the payment, and only from the business first shown for this client: to the single
 // business owed, or to this client's own remembered choice. Otherwise the warning below offers each one.
 const startCheck=useCallback((customerId,entityId,auto)=>{
  const n=++run.current,others=entities.filter(e=>e.active && String(e.billing_entity_id)!==String(entityId));
  setCheck({pick,entityId,auto,status:'pending',open:[],failed:[]});
  Promise.all(others.map(e=>receiptCall(`/open-obligations?customerId=${customerId}&entityId=${e.billing_entity_id}`).then(d=>({e,open:Boolean(d.obligations?.length)}),()=>({e,failed:true})))).then(results=>{
   if(n!==run.current)return;
   const open=results.filter(r=>r.open).map(r=>r.e),failed=results.filter(r=>r.failed).map(r=>r.e);
   setCheck({pick,entityId,auto,status:failed.length?'failed':'done',open,failed});
   // A business chosen meanwhile stays.
   if(failed.length || !auto || String(latest.current.entityId)!==String(entityId))return;
   const remembered=sessionStorage.getItem(`ds2.business.${accountId}.${customerId}`);
   const target=open.length===1?open[0]:open.find(e=>String(e.billing_entity_id)===remembered);
   if(target)switchBusiness(target.billing_entity_id);
  });
 },[entities,pick,accountId,switchBusiness]);
 useEffect(()=>{
  if(!state || !entities.length || check.pick===pick)return;
  const first=seen.current!==pick;seen.current=pick;
  if(!state.obligations.length)startCheck(latest.current.customerId,latest.current.entityId,first);
 },[state,entities,pick,check.pick,startCheck]);
 const owesHere=Boolean(state?.obligations.length),checked=check.pick===pick?check:null;
 const checking=Boolean(state) && !owesHere && checked?.status!=='done';
 const pendingCheck=Boolean(state) && !owesHere && (checked?checked.status==='pending':!entitiesError);
 const retryCheck=()=>startCheck(form.customerId,form.entityId,checked?.auto && String(checked.entityId)===String(form.entityId));
 const owedElsewhere=state && !owesHere && checked?checked.open.filter(e=>String(e.billing_entity_id)!==String(form.entityId)):[];
 // A switch from the warning is a choice of business, so it is remembered for this client as the picker does.
 const chooseBusiness=entityId=>{sessionStorage.setItem(`ds2.business.${accountId}.${form.customerId}`,String(entityId));switchBusiness(entityId);};
 const clientName=useCustomerName(customerData,form.customerId).name;
 const businessName=entities.find(e=>String(e.billing_entity_id)===String(form.entityId))?.name;
 const named=Boolean(clientName && businessName);
 const change=(field,value)=>{if(['customerId','entityId'].includes(field) && String(form[field] ?? '')===String(value ?? ''))return;key.current=null;setResult(null);setForm(f=>({...f,[field]:value}));if(['amount','reference'].includes(field))touch(field);if(['customerId','entityId'].includes(field)){revision.current++;setState(null);setLines({});}if(field==='customerId'){run.current++;setPick(p=>p+1);setCheck({pick:null});}if(field==='amount' && state)setLines(allocateOldest(state.obligations,parse(value)));};
 const referenceLabel=form.method==='cash'?'Cash note (optional)':'Check / payment reference';
 const received=parse(form.amount),entries=Object.entries(lines).filter(([,amount])=>amount!==''),applied=entries.reduce((n,[,amount])=>n+(parse(amount) || 0),0),remaining=(received || 0)-applied;
 const suggested=state?allocateOldest(state.obligations,received):{};
 const override=JSON.stringify(suggested)!==JSON.stringify(lines);
 let validation='';
 if(!received || received<1 || received>9999999999)validation='Enter a positive received amount with at most two decimals.';
 else if(entries.some(([,amount])=>!Number.isFinite(parse(amount)) || parse(amount)<=0))validation='Allocation lines must be positive. Clear a line to leave that invoice unpaid.';
 else if(applied>received)validation='Applied total exceeds the received amount.';
 else if(entries.some(([id,amount])=>parse(amount)>(state?.obligations.find(o=>String(o.obligation_id)===id)?.openCents || 0)))validation='An allocation exceeds the invoice remaining amount.';
 else if(!form.date || form.date>today())validation='Choose a payment date that is not in the future.';
 else if(form.method!=='cash' && !form.reference.trim())validation='Enter the check or payment reference.';
 else if(override && !form.reason.trim())validation='Give a reason for changing the oldest-first allocation.';
 // A confirmation shows only what was reviewed: a change of business, amount or allocations closes it.
 const reviewed=JSON.stringify([form.customerId,form.entityId,form.amount,state?.ledgerFingerprint,lines]);
 // The same rules, field by field (the summary Alert still names the first one). Each field shows its own error once the
 // user has typed in or left it, whatever the other fields hold; the date always starts valid, so it needs no interaction.
 const amountError=Boolean(touched.amount) && (!received || received<1 || received>9999999999);
 const dateError=!form.date || form.date>today();
 const referenceError=Boolean(touched.reference) && form.method!=='cash' && !form.reference.trim();
 const reasonError=override && !form.reason.trim();
 const resultRef=useRef(null),focusResult=useRef(false);
 // Move focus once per saved receipt, again when the confirmation has finished closing (it returns focus to its opener).
 useEffect(()=>{if(result && focusResult.current)resultRef.current?.focus();},[result]);
 const focusSavedResult=()=>{if(focusResult.current){focusResult.current=false;resultRef.current?.focus();}};
 const ready=Boolean(state) && !validation && !checking && named;
 const confirmOpen=confirm!==null && confirm===reviewed;
 // Dropped for good, so returning to the same values does not reopen it.
 useEffect(()=>{if(confirm!==null && confirm!==reviewed)setConfirm(null);},[confirm,reviewed]);
 const submit=async()=>{
  if(flight.current || !ready || confirm!==reviewed)return;
  flight.current=true;setBusy(true);setError('');setFailure(null);key.current ||= window.crypto.randomUUID();
  try{const response=await receiptCall('/receipts','post',{...form,customerId:Number(form.customerId),ledgerFingerprint:state.ledgerFingerprint,allocations:entries.map(([obligationId,amount])=>({obligationId,amount}))},key.current);focusResult.current=true;setResult(response);setConfirm(null);setTouched({});setState(null);setLines({});setForm(f=>({...f,amount:'',reference:'',reason:'',duplicateReason:''}));key.current=null;await load();}
  // A lost connection or server failure keeps the confirmation open so Record payment retries with the same key;
  // a refusal (for example, the open invoices changed) closes it so the allocations can be refreshed.
  catch(e){const retryable=Boolean(e?.isAxiosError && (!e.response || e.response.status>=500));setError(receiptError(e));setFailure(retryable?'retry':'refused');if(!retryable)setConfirm(null);}finally{flight.current=false;setBusy(false);}
 };
 return <Stack spacing={2} sx={{maxWidth:1150}}>
  <PageHeader title='Receive payment' subtitle='Enter the check once. Apply it to open invoices, oldest first. Any remainder stays as credit for this business and is used at the next billing.'/>
  {loadError && <LoadError message={loadError} onRetry={load} />}
  {error && !confirmOpen && <Alert severity='error'>{error}{failure==='retry' && ' The payment may already have been recorded. Check Payment receipts before entering it again.'}<Button variant='outlined' onClick={load} disabled={busy}>Refresh open invoices</Button></Alert>}
  {entitiesError && <LoadError message={`The businesses could not be loaded, so the payment cannot be reviewed. ${entitiesError}`} onRetry={()=>setEntitiesAttempt(n=>n+1)} />}
  {result && <Alert ref={resultRef} tabIndex={-1} severity='success'>Receipt #{result.receipt.receipt_id} saved. Applied {formatMoney(result.applied)}; credit {formatMoney(result.remainingCredit)}. <Link to={`/payments/receipts/${result.receipt.receipt_id}`}>View receipt</Link></Alert>}
  <SummaryCard label='Receipt details'>
   <Stack direction={{xs:'column',md:'row'}} spacing={2}>
    <CustomerPicker native size='small' customerData={customerData} InputLabelProps={{shrink:true}} label='Client' value={form.customerId} onChange={value=>change('customerId',value)} disabled={busy} fullWidth />
    {/* Room for a long business name beside the client; stacked below md, it already spans the card. */}
    <Box sx={{minWidth:{md:300}}}><EntityPicker inputProps={{'aria-label':'Billing business'}} customerId={form.customerId} value={form.entityId} onChange={v=>change('entityId',v)} disabled={busy}/></Box>
   </Stack>
   {owedElsewhere.length>0 && <Alert severity='warning' action={<Stack direction='row' spacing={1}>{owedElsewhere.map(e=><Button key={e.billing_entity_id} color='inherit' size='small' disabled={busy} onClick={()=>chooseBusiness(e.billing_entity_id)}>Switch to {e.name}</Button>)}</Stack>}>This client has open invoices in {owedElsewhere.map(e=>e.name).join(', ')}</Alert>}
   {state && !owesHere && checked?.status==='failed' && <LoadError message={`Open invoices could not be checked in ${checked.failed.map(e=>e.name).join(', ')}. Check again before recording this payment.`} onRetry={retryCheck} />}
   <Stack direction={{xs:'column',md:'row'}} spacing={2}>
    <TextField variant='outlined' size='small' InputLabelProps={{shrink:true}} label='Amount received' required error={amountError} helperText={amountError?'Enter a positive amount with at most two decimals.':undefined} value={form.amount} onChange={e=>change('amount',e.target.value)} onBlur={()=>touch('amount')} inputProps={{inputMode:'decimal','aria-label':'Amount received'}} disabled={busy}/>
    <TextField variant='outlined' size='small' label='Payment date' inputProps={{'aria-label':'Payment date'}} type='date' required error={dateError} helperText={dateError?'Choose a date that is not in the future.':undefined} InputLabelProps={{shrink:true}} value={form.date} onChange={e=>change('date',e.target.value)} disabled={busy}/>
    <TextField variant='outlined' size='small' select SelectProps={{native:true}} InputLabelProps={{shrink:true}} label='Method' value={form.method} onChange={e=>change('method',e.target.value)} disabled={busy}>{PAYMENT_METHODS.map(m=><option key={m.value} value={m.value}>{m.label}</option>)}</TextField>
    <TextField variant='outlined' size='small' InputLabelProps={{shrink:true}} sx={{minWidth:240,flex:1}} label={referenceLabel} inputProps={{'aria-label':referenceLabel}} required={form.method!=='cash'} error={referenceError} helperText={referenceError?'Enter the check or payment reference.':undefined} value={form.reference} onChange={e=>change('reference',e.target.value)} onBlur={()=>touch('reference')} disabled={busy}/>
   </Stack>
  </SummaryCard>
  <SummaryCard label='Open invoices'>
   <Stack direction='row' alignItems='center' justifyContent='space-between'>
    <Typography component='h2' variant='h6'>Open invoices</Typography>
    <Button variant='outlined' disabled={!state || busy} onClick={()=>{setLines(allocateOldest(state.obligations,received));key.current=null;}}>Apply oldest first</Button>
   </Stack>
   <Typography variant='body2'>An invoice keeps its original date when carried onto a newer statement.</Typography>
   {loading?<SectionSkeleton label='Loading open invoices' />:pendingCheck?<SectionSkeleton label='Checking the client’s other businesses for open invoices' />:state && !owesHere?<EmptyState title='No open invoices. The payment will remain as credit.' />:null}
   {owesHere && <TableContainer><Table size='small' aria-label='Invoice allocation'>
    <TableHead><TableRow>
     <TableCell>Invoice / original date</TableCell><TableCell>Carried on</TableCell>
     <TableCell align='right'>Remaining</TableCell><TableCell align='right'>Apply</TableCell>
    </TableRow></TableHead>
    <TableBody>{state?.obligations.map(o=><TableRow key={o.obligation_id}>
     <TableCell>
      {o.invoice_number || `Invoice ${o.original_invoice_id}`}
      <Typography variant='caption' display='block'>
       {o.obligation_date?formatDate(o.obligation_date,{calendarDate:true}):'Unknown legacy age'}
      </Typography>
     </TableCell>
     <TableCell title={o.carrying_invoice_id?`Statement ID: ${o.carrying_invoice_id}`:undefined}>
      {o.carrying_invoice_id && o.carrying_invoice_id!==o.original_invoice_id?'Later statement':'Original statement'}
     </TableCell>
     <TableCell align='right'>{money(o.openCents)}</TableCell>
     <TableCell align='right'>
      <TextField variant='outlined' label='Apply amount' InputLabelProps={{shrink:true}} value={lines[o.obligation_id] ?? ''} disabled={busy} size='small'
       inputProps={{inputMode:'decimal',style:{textAlign:'right',fontVariantNumeric:'tabular-nums'},'aria-label':`Apply to ${o.invoice_number || o.obligation_id}`}}
       onChange={e=>{key.current=null;setLines(l=>({...l,[o.obligation_id]:e.target.value}));}}/>
     </TableCell>
    </TableRow>)}</TableBody>
   </Table></TableContainer>}
   <StatTileGroup>
    <StatTile hero title='Received' value={money(received)} explanation='The payment amount available to apply to this business’s oldest open invoices first.'/>
    <StatTile title='Applied' value={money(applied)} explanation='Total assigned to invoices. The suggestion starts with the oldest invoice and continues until the payment runs out.'/>
    <StatTile title={remaining<0?'Over-applied':'Remaining credit'} value={<Typography component='span' variant='inherit' color={remaining<0?'error':undefined}>{money(Math.abs(remaining))}</Typography>} explanation={remaining<0?'The amounts entered on invoices exceed the amount received. Lower an allocation before recording the payment.':'The amount received minus the amounts entered on invoices, with any positive remainder saved as credit for this client and business.'}/>
   </StatTileGroup>
  </SummaryCard>
  <TextField variant='outlined' size='small' label='Allocation reason' inputProps={{'aria-label':'Allocation reason'}} required={override} error={reasonError} helperText={reasonError?'Give a reason for changing the oldest-first allocation.':'Required when changing the oldest-first suggestion.'} multiline value={form.reason} onChange={e=>change('reason',e.target.value)} disabled={busy}/>
  {error.toLowerCase().includes('duplicate') && <TextField variant='outlined' size='small' label='Reason to record a similar receipt' value={form.duplicateReason} onChange={e=>change('duplicateReason',e.target.value)} disabled={busy}/>}
  {state && validation && form.amount && <Alert severity='info'>{validation}</Alert>}
  {state && !validation && !checking && !named && <SectionSkeleton rows={1} label='Waiting for the client and business names before review' />}
  <FormActions primaryLabel='Review payment' primaryType='button' onPrimary={()=>setConfirm(reviewed)} primaryDisabled={busy || loading || !ready}/>
  <Dialog aria-labelledby='receive-payment-confirmation' open={confirmOpen} onClose={()=>{if(!busy)setConfirm(null);}} TransitionProps={{onExited:focusSavedResult}} fullWidth><DialogTitle id='receive-payment-confirmation'>Confirm received payment</DialogTitle><DialogContent>{error && failure==='retry' && <Alert severity='error' sx={{mb:1}}>{error} Record payment again to retry; the check will not be recorded twice.</Alert>}<Typography>{[clientName,businessName,methodLabel(form.method)].filter(Boolean).join(' · ')}</Typography><Typography>Received {money(received)} · Applied {money(applied)} · Remaining credit {money(remaining)}</Typography>{state?.obligations.filter(o=>lines[o.obligation_id]).map(o=><Typography key={o.obligation_id}>{o.invoice_number || `Invoice ${o.original_invoice_id}`}: {money(o.openCents)} → {money(o.openCents-parse(lines[o.obligation_id]))}</Typography>)}</DialogContent><DialogActions><Button variant='text' disabled={busy} onClick={()=>setConfirm(null)}>Cancel</Button><Button variant='contained' disabled={busy} aria-busy={busy || undefined} startIcon={busy ? <CircularProgress size={16} color='inherit'/> : undefined} onClick={submit}>Record payment</Button></DialogActions></Dialog>
 </Stack>;
}
