import { EmptyState, LoadError, SectionSkeleton } from '../../Components/Design/AsyncState';
import React,{useCallback,useContext,useEffect,useRef,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import {LinearProgress,Alert,Button,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,TextField,Typography} from '@mui/material';
import {context} from '../../App';
import {receiptCall,receiptError} from '../../Services/ApiCalls/ReceiptCalls';
import {entitiesCall,entityError} from '../../Services/ApiCalls/BillingEntitiesCalls';
import ConfirmDialog from '../../Components/Dialogs/ConfirmDialog';
import {useCustomerName} from '../../Components/Lookups/CustomerPicker';
import {PageHeader,SummaryCard,DetailRows,StatTile,StatTileGroup,TimestampText,formatMoney,formatDate} from '../../Components/Design';
import {methodLabel} from './paymentMethods';
// Receipt actions that are confirmed before they are posted. describe: worded from the receipt's own
// description when shown. color: the confirm button's colour (left out for destructive actions, which
// keep ConfirmDialog's error default).
const confirmations={
 flag:{title:'Flag receipt as bounced',describe:r=>`Flag the complete ${r} as bounced.`,label:'Flag receipt',path:'exceptions',body:{condition:'bounced_check'}},
 reverse:{title:'Reverse complete receipt',describe:r=>`Reverse the complete ${r}. This restores every invoice application and cancels its remaining credit.`,label:'Reverse receipt',path:'reversals',body:{}},
 rollForward:{title:'Roll correction into next statement',describe:r=>`Resolve the reversed ${r} by carrying the correction into the next statement.`,label:'Roll forward',path:'resolve',body:{action:'roll_forward'},color:'primary'},
 revision:{title:'Create statement revisions',describe:r=>`Resolve the reversed ${r} by creating statement revisions.`,label:'Create revisions',path:'resolve',body:{action:'revision'},color:'primary'}
};
// Receipt history event codes as shown. Codes not listed read in sentence case: 'resolved_roll_forward' is 'Resolved roll forward'.
const EVENT_LABELS={reversed:'Reversed',exception_flagged:'Exception flagged',application_corrected:'Application corrected'};
export const receiptEventLabel=kind=>{
 if(EVENT_LABELS[kind])return EVENT_LABELS[kind];
 const words=String(kind || '').replaceAll('_',' ').trim().toLowerCase();
 return words?words[0].toUpperCase()+words.slice(1):'—';
};
// A right-aligned row of receipt actions.
const ActionRow=({children})=><Stack direction='row' useFlexGap flexWrap='wrap' justifyContent='flex-end' gap={1}>{children}</Stack>;
function HistoricalReceiptNotice({ receipt }) {
   const payment = /^legacy-payment\/(\d+)$/.exec(receipt.source_key);
   const retainer = /^legacy-retainer\/(\d+)$/.exec(receipt.source_key);

   let link;
   if (payment) {
      link = <Link to={`/payments/receipts/legacy/${payment[1]}/view?historical=1`}>View legacy payment</Link>;
   } else if (retainer) {
      link = <Link to={`/payments/retainers/${retainer[1]}/view`}>View legacy retainer</Link>;
   }
   return <Alert severity='info'>Historical payment record. {link || 'No linked legacy record is available.'}</Alert>;
}

export default function ReceiptDetailPage({customerData}){
 const {receiptId}=useParams();
 return <ReceiptDetail key={receiptId} receiptId={receiptId} customerData={customerData}/>;
}

function ReceiptDetail({receiptId,customerData}){
 const {loggedInUser}=useContext(context),admin=['admin','super admin'].includes((loggedInUser.accessLevel || '').toLowerCase());
 const [data,setData]=useState(null),[error,setError]=useState(''),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[applicationId,setApplicationId]=useState(''),[obligationId,setObligationId]=useState(''),[open,setOpen]=useState([]);const flight=useRef(false),key=useRef(null),revision=useRef(0);
 const [loading,setLoading]=useState(true),[loadError,setLoadError]=useState(''),[pending,setPending]=useState(null),[entities,setEntities]=useState([]),[entitiesError,setEntitiesError]=useState(''),[entitiesAttempt,setEntitiesAttempt]=useState(0);
 useEffect(()=>{let live=true;setEntitiesError('');entitiesCall().then(d=>{if(live)setEntities(d.entities || []);}).catch(e=>{if(live)setEntitiesError(entityError(e));});return()=>{live=false;};},[entitiesAttempt]);
 const load=useCallback(async()=>{
  const request=++revision.current;setLoading(true);setLoadError('');setError('');setApplicationId('');setObligationId('');
  try{const d=await receiptCall(`/receipts/${receiptId}`);if(request!==revision.current)return;
   const o=await receiptCall(`/open-obligations?customerId=${d.receipt.customer_id}&entityId=${d.receipt.billing_entity_id}`);
   if(request!==revision.current)return;setOpen(o.obligations);setData(d);
  }catch(e){if(request===revision.current){setLoadError(receiptError(e));setData(null);}}finally{if(request===revision.current)setLoading(false);}
 },[receiptId]);
 useEffect(()=>{setData(null);setOpen([]);setReason('');setMessage('');setPending(null);key.current=null;load();return()=>{revision.current+=1;};},[load]);
 const submit=async(path,body)=>{if(flight.current)return;flight.current=true;setBusy(true);setError('');key.current ||= window.crypto.randomUUID();try{const r=await receiptCall(`/receipts/${receiptId}/${path}`,'post',{...body,reason,ledgerFingerprint:data.ledgerFingerprint},key.current);setMessage(r.message);key.current=null;await load();}catch(e){setError(receiptError(e));}finally{flight.current=false;setBusy(false);}};
 const flag=data?.events.some(e=>e.kind==='exception_flagged'),reversed=data?.events.some(e=>e.kind==='reversed'),resolved=data?.events.some(e=>e.kind.startsWith('resolved_'));
 const applications=data?.applications.filter(a=>a.direction===1 && !a.finalized && !a.credit_id && !data.applications.some(r=>r.reversal_of===a.application_id)) || [];
 // Display totals include finalized and credit-funded applications that still stand.
 const reversedIds=new Set(data?.applications.filter(a=>a.reversal_of!=null).map(a=>String(a.reversal_of)));
 const appliedCents=data?.applications.reduce((sum,a)=>Number(a.direction)===1 && !reversedIds.has(String(a.application_id))
  ? sum+Math.round(Number(a.amount)*100) : sum,0);
 const heldCents=(data?.credits || []).reduce((sum,c)=>sum+Number(c.availableCents || 0),0);
 // Names for the header and confirmations: from the receipt when it has them, else looked up by ID.
 const client=useCustomerName(customerData,data?.receipt.customer_id,data?.receipt.display_name);
 const clientName=data && client.name;
 const businessName=data && (data.receipt.billing_entity_name || entities.find(e=>Number(e.billing_entity_id)===Number(data.receipt.billing_entity_id))?.name);
 const businessError=data && !businessName && (entitiesError || (entities.length?'The billing business could not be found.':''));
 const retryNames=()=>{if(client.error)client.retry();if(businessError)setEntitiesAttempt(n=>n+1);};
 // Worded when shown, so the client name is the one known now; cancelling waits for it.
 const cancelText=data && `Cancel receipt #${receiptId} from ${clientName} for ${formatMoney(data.receipt.amount)}. This reverses every application.`;
 // The other confirmations name the client by ID until its name arrives, and say when the date is missing.
 const receiptText=data && [`receipt #${receiptId}`,`from ${clientName || `Client #${data.receipt.customer_id}`}`,`for ${formatMoney(data.receipt.amount)}`,
  data.receipt.receipt_date && `received ${formatDate(data.receipt.receipt_date,{calendarDate:true})}`].filter(Boolean).join(' ');
 const dateNote=data && !data.receipt.receipt_date?' Payment date unavailable.':'';
 const askCancel=()=>setPending({title:'Cancel unissued receipt',label:'Yes, cancel receipt',dismissLabel:'Keep receipt',path:'cancellations',body:{},cancel:true});
 const askCorrect=()=>{
  const from=applications.find(a=>String(a.application_id)===applicationId),to=open.find(o=>String(o.obligation_id)===obligationId);
  setPending({title:'Move application',label:'Move application',color:'primary',path:`applications/${applicationId}/correct`,body:{obligationId,amount:from?.amount},
   description:`Move ${formatMoney(from?.amount)} from ${from?.invoice_number || 'Historical opening balance'} to ${to?.invoice_number}. The received amount stays the same.`});
 };
 return <Stack spacing={2} sx={{maxWidth:1050}}>
  <PageHeader title={`Receipt #${receiptId}`} subtitle={data && [clientName,businessName,data.receipt.receipt_date && formatDate(data.receipt.receipt_date,{calendarDate:true})].filter(Boolean).join(' · ')}/>
  {error && <Alert severity='error'>{error}<Button variant='outlined' onClick={load}>Refresh receipt</Button></Alert>}
  {data && (client.error || businessError) && <LoadError onRetry={retryNames} message={[client.error,businessError].filter(Boolean).join(' ')} />}
  {message && <Alert severity='success'>{message}</Alert>}
  {loadError && <LoadError message={loadError} onRetry={load} />}
  {loading && (data ? <LinearProgress /> : <SectionSkeleton label='Loading receipt and open invoices' />)}
  {data && <>
   <SummaryCard label='Receipt summary'>
    <StatTileGroup>
     <StatTile hero title='Received' value={formatMoney(data.receipt.amount)} explanation='The original amount recorded on this receipt.'/>
     <StatTile title='Applied' value={formatMoney(appliedCents/100)} explanation='Total applied to invoices, excluding reversed applications.'/>
     <StatTile title='Held credit' value={formatMoney(heldCents/100)} explanation='Remaining credit across the credit records for this receipt, including blocked amounts.'/>
    </StatTileGroup>
    <DetailRows rows={[
     ['Payment date',formatDate(data.receipt.receipt_date,{calendarDate:true})],
     ['Method',methodLabel(data.receipt.method) || '—'],['Reference',data.receipt.reference || '—']
    ]}/>
   </SummaryCard>
   <Typography variant='h6' component='h2'>Applications</Typography>
   {!data.applications.length ? <EmptyState title='No applications.' /> : <TableContainer><Table size='small' aria-label='Applications'>
    <TableHead><TableRow><TableCell>Invoice</TableCell><TableCell align='right'>Amount</TableCell><TableCell>Status</TableCell></TableRow></TableHead>
    <TableBody>{data.applications.map(a=><TableRow key={a.application_id} title={`Application ID: ${a.application_id}; invoice balance ID: ${a.obligation_id}`}>
     <TableCell>{a.invoice_number || 'Historical opening balance'}</TableCell><TableCell align='right'>{formatMoney(a.amount)}</TableCell>
     <TableCell>{Number(a.direction)===-1?'Reversal':reversedIds.has(String(a.application_id))?'Reversed':'Applied'}</TableCell>
    </TableRow>)}</TableBody>
   </Table></TableContainer>}
   {data.receipt.source_kind!=='manual'?<HistoricalReceiptNotice receipt={data.receipt}/>:!admin?<Alert severity='info'>Only admins can correct applications or apply a bounced-check exception.</Alert>:<>
  <TextField variant='outlined' size='small' label='Reason for correction' multiline value={reason} onChange={e=>{key.current=null;setReason(e.target.value);}} disabled={busy}/>
  {!flag && !reversed && <><Typography variant='h6'>Correct one application</Typography><Typography>Before finalization, move an application to the correct invoice without changing the received amount. Finalized applications are locked.</Typography><TextField variant='outlined' size='small' select SelectProps={{native:true}} InputLabelProps={{shrink:true}} label='Application to correct' value={applicationId} onChange={e=>{key.current=null;setApplicationId(e.target.value);}}><option value=''>Choose application</option>{applications.map(a=><option key={a.application_id} value={a.application_id}>{a.invoice_number || 'Historical opening balance'} · {formatMoney(a.amount)}</option>)}</TextField><TextField variant='outlined' size='small' select SelectProps={{native:true}} InputLabelProps={{shrink:true}} label='Correct open invoice' value={obligationId} onChange={e=>{key.current=null;setObligationId(e.target.value);}}><option value=''>Choose invoice</option>{open.map(o=><option key={o.obligation_id} value={o.obligation_id}>{o.invoice_number} · {formatMoney(o.openCents/100)}</option>)}</TextField>
   <ActionRow><Button variant='contained' disabled={busy || !reason.trim() || !applicationId || !obligationId} onClick={askCorrect}>Correct application</Button></ActionRow>
   <ActionRow>{data.receipt.method==='check' && <Button variant='outlined' color='error' disabled={busy || !reason.trim()} onClick={()=>setPending(confirmations.flag)}>Flag complete receipt as bounced</Button>}<Button variant='outlined' color='error' disabled={busy || !reason.trim() || data.applications.some(a=>a.finalized) || !clientName} onClick={askCancel}>Cancel unissued receipt entered in error</Button></ActionRow></>}
  {flag && !reversed && <><Alert severity='warning'>Reversing this receipt restores every invoice application and cancels its remaining credit.</Alert><ActionRow><Button disabled={busy || !reason.trim()} color='error' variant='outlined' onClick={()=>setPending(confirmations.reverse)}>Reverse complete receipt</Button></ActionRow></>}
  {reversed && flag && !resolved && <><Alert severity='info'>The whole receipt is reversed. Resolve its statement correction.</Alert><ActionRow><Button variant='outlined' disabled={busy || !reason.trim()} onClick={()=>setPending(confirmations.rollForward)}>Roll correction into next statement</Button><Button variant='outlined' disabled={busy || !reason.trim()} onClick={()=>setPending(confirmations.revision)}>Create statement revisions</Button></ActionRow></>}
 </>}
   <Typography component='h2' variant='h6'>Remaining receipt credit</Typography>
   {data.credits?.length?<TableContainer><Table size='small' aria-label='Remaining receipt credit'>
    <TableHead><TableRow><TableCell>Billing business</TableCell><TableCell align='right'>Remaining credit</TableCell><TableCell>Status</TableCell></TableRow></TableHead>
    <TableBody>{data.credits.map(c=><TableRow key={c.credit_id}>
     <TableCell>{c.business || 'Business name unavailable'}</TableCell><TableCell align='right'>{formatMoney(Number(c.availableCents || 0)/100)}</TableCell>
     <TableCell>{c.receiptBlocked?'Blocked by receipt exception':'Available'}</TableCell>
    </TableRow>)}</TableBody>
   </Table></TableContainer>:<EmptyState title='No held credit.' />}
   <Typography component='h2' variant='h6'>Receipt history</Typography>
   {!data.events.length ? <EmptyState title='No receipt history recorded.' /> : <TableContainer><Table size='small' aria-label='Receipt history'>
    <TableHead><TableRow><TableCell>Date</TableCell><TableCell>Event</TableCell><TableCell>Reason</TableCell></TableRow></TableHead>
    <TableBody>{data.events.map(e=><TableRow key={e.event_id}>
     <TableCell><TimestampText value={e.created_at}/></TableCell><TableCell>{receiptEventLabel(e.kind)}</TableCell><TableCell>{e.reason}</TableCell>
    </TableRow>)}</TableBody>
   </Table></TableContainer>}
  </>}
  {pending && <ConfirmDialog title={pending.title} description={pending.cancel?cancelText:pending.describe?pending.describe(receiptText)+dateNote:pending.description} confirmLabel={pending.label} cancelLabel={pending.dismissLabel} confirmColor={pending.color} onCancel={()=>setPending(null)} onConfirm={()=>{setPending(null);submit(pending.path,pending.body);}}/>}</Stack>;
}
