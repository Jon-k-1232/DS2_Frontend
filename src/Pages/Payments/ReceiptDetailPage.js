import React,{useCallback,useContext,useEffect,useRef,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import {Alert,Button,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,TextField,Typography} from '@mui/material';
import {context} from '../../App';
import {receiptCall,receiptError} from '../../Services/ApiCalls/ReceiptCalls';
import ConfirmDialog from '../../Components/Dialogs/ConfirmDialog';
import {PageHeader,SummaryCard,DetailRows,StatTile,StatTileGroup,TimestampText,formatMoney,formatDate} from '../../Components/Design';
// Receipt actions that are confirmed before they are posted.
const confirmations={
 flag:{title:'Flag receipt as bounced?',description:'This flags the complete receipt as bounced.',label:'Flag receipt',path:'exceptions',body:{condition:'bounced_check'}},
 reverse:{title:'Reverse complete receipt?',description:'Reversing this receipt restores every invoice application and cancels its remaining credit.',label:'Reverse receipt',path:'reversals',body:{}},
 rollForward:{title:'Roll correction into next statement?',description:'This resolves the reversed receipt by carrying the correction into the next statement.',label:'Roll forward',path:'resolve',body:{action:'roll_forward'}},
 revision:{title:'Create statement revisions?',description:'This resolves the reversed receipt by creating statement revisions.',label:'Create revisions',path:'resolve',body:{action:'revision'}}
};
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

export default function ReceiptDetailPage(){
 const {receiptId}=useParams(),{loggedInUser}=useContext(context),admin=['admin','super admin'].includes((loggedInUser.accessLevel || '').toLowerCase());
 const [data,setData]=useState(null),[error,setError]=useState(''),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[applicationId,setApplicationId]=useState(''),[obligationId,setObligationId]=useState(''),[open,setOpen]=useState([]);const flight=useRef(false),key=useRef(null),revision=useRef(0);
 const [pending,setPending]=useState(null);
 const load=useCallback(async()=>{
  const request=++revision.current;setData(null);setOpen([]);setError('');setApplicationId('');setObligationId('');
  try{const d=await receiptCall(`/receipts/${receiptId}`);if(request!==revision.current)return;
   const o=await receiptCall(`/open-obligations?customerId=${d.receipt.customer_id}&entityId=${d.receipt.billing_entity_id}`);
   if(request!==revision.current)return;setOpen(o.obligations);setData(d);
  }catch(e){if(request===revision.current)setError(receiptError(e));}
 },[receiptId]);
 useEffect(()=>{setReason('');setMessage('');setPending(null);key.current=null;load();return()=>{revision.current+=1;};},[load]);
 const submit=async(path,body)=>{if(flight.current)return;flight.current=true;setBusy(true);setError('');key.current ||= window.crypto.randomUUID();try{const r=await receiptCall(`/receipts/${receiptId}/${path}`,'post',{...body,reason,ledgerFingerprint:data.ledgerFingerprint},key.current);setMessage(r.message);key.current=null;await load();}catch(e){setError(receiptError(e));}finally{flight.current=false;setBusy(false);}};
 const flag=data?.events.some(e=>e.kind==='exception_flagged'),reversed=data?.events.some(e=>e.kind==='reversed'),resolved=data?.events.some(e=>e.kind.startsWith('resolved_'));
 const applications=data?.applications.filter(a=>a.direction===1 && !a.finalized && !a.credit_id && !data.applications.some(r=>r.reversal_of===a.application_id)) || [];
 // Display totals include finalized and credit-funded applications that still stand.
 const reversedIds=new Set(data?.applications.filter(a=>a.reversal_of!=null).map(a=>String(a.reversal_of)));
 const appliedCents=data?.applications.reduce((sum,a)=>Number(a.direction)===1 && !reversedIds.has(String(a.application_id))
  ? sum+Math.round(Number(a.amount)*100) : sum,0);
 const heldCents=(data?.credits || []).reduce((sum,c)=>sum+Number(c.availableCents || 0),0);
 return <Stack spacing={2} sx={{p:3,maxWidth:1050}}>
  <PageHeader title={`Receipt #${receiptId}`}/>
  {error && <Alert severity='error'>{error}<Button onClick={load}>Refresh receipt</Button></Alert>}
  {message && <Alert severity='success'>{message}</Alert>}
  {!data && !error && <Typography role='status'>Loading receipt and open invoices…</Typography>}
  {data && <>
   <SummaryCard label='Receipt summary'>
    <StatTileGroup>
     <StatTile hero title='Received' value={formatMoney(data.receipt.amount)} explanation='The original amount recorded on this receipt.'/>
     <StatTile title='Applied' value={formatMoney(appliedCents/100)} explanation='Total applied to invoices, excluding reversed applications.'/>
     <StatTile title='Held credit' value={formatMoney(heldCents/100)} explanation='Remaining credit across the credit records for this receipt, including blocked amounts.'/>
    </StatTileGroup>
    <DetailRows rows={[
     ['Payment date',formatDate(data.receipt.receipt_date,{calendarDate:true})],
     ['Method',data.receipt.method || '—'],['Reference',data.receipt.reference || '—']
    ]}/>
   </SummaryCard>
   <Typography variant='h6' component='h2'>Applications</Typography>
   <TableContainer><Table size='small' aria-label='Applications'>
    <TableHead><TableRow><TableCell>Invoice</TableCell><TableCell align='right'>Amount</TableCell><TableCell>Status</TableCell></TableRow></TableHead>
    <TableBody>{data.applications.map(a=><TableRow key={a.application_id} title={`Application ID: ${a.application_id}; invoice balance ID: ${a.obligation_id}`}>
     <TableCell>{a.invoice_number || 'Historical opening balance'}</TableCell><TableCell align='right'>{formatMoney(a.amount)}</TableCell>
     <TableCell>{Number(a.direction)===-1?'Reversal':reversedIds.has(String(a.application_id))?'Reversed':'Applied'}</TableCell>
    </TableRow>)}</TableBody>
   </Table></TableContainer>
   {data.receipt.source_kind!=='manual'?<HistoricalReceiptNotice receipt={data.receipt}/>:!admin?<Alert severity='info'>Only admins can correct applications or apply a bounced-check exception.</Alert>:<>
  <TextField label='Reason for correction' multiline value={reason} onChange={e=>{key.current=null;setReason(e.target.value);}} disabled={busy}/>
  {!flag && !reversed && <><Typography variant='h6'>Correct one application</Typography><Typography>Before finalization, move an application to the correct invoice without changing the received amount. Finalized applications are locked.</Typography><TextField select SelectProps={{native:true}} InputLabelProps={{shrink:true}} label='Application to correct' value={applicationId} onChange={e=>{key.current=null;setApplicationId(e.target.value);}}><option value=''>Choose application</option>{applications.map(a=><option key={a.application_id} value={a.application_id}>{a.invoice_number || 'Historical opening balance'} · ${Number(a.amount).toFixed(2)}</option>)}</TextField><TextField select SelectProps={{native:true}} InputLabelProps={{shrink:true}} label='Correct open invoice' value={obligationId} onChange={e=>{key.current=null;setObligationId(e.target.value);}}><option value=''>Choose invoice</option>{open.map(o=><option key={o.obligation_id} value={o.obligation_id}>{o.invoice_number} · ${(o.openCents/100).toFixed(2)}</option>)}</TextField><Button disabled={busy || !reason.trim() || !applicationId || !obligationId} onClick={()=>submit(`applications/${applicationId}/correct`,{obligationId,amount:applications.find(a=>String(a.application_id)===applicationId)?.amount})}>Correct application</Button><Button color='error' disabled={busy || !reason.trim() || data.applications.some(a=>a.finalized)} onClick={()=>submit('cancellations',{})}>Cancel unissued receipt entered in error</Button>{data.receipt.method==='check' && <Button disabled={busy || !reason.trim()} onClick={()=>setPending(confirmations.flag)}>Flag complete receipt as bounced</Button>}</>}
  {flag && !reversed && <><Alert severity='warning'>Reversing this receipt restores every invoice application and cancels its remaining credit.</Alert><Button disabled={busy || !reason.trim()} color='error' variant='contained' onClick={()=>setPending(confirmations.reverse)}>Reverse complete receipt</Button></>}
  {reversed && flag && !resolved && <><Alert severity='info'>The whole receipt is reversed. Resolve its statement correction.</Alert><Button disabled={busy || !reason.trim()} onClick={()=>setPending(confirmations.rollForward)}>Roll correction into next statement</Button><Button disabled={busy || !reason.trim()} onClick={()=>setPending(confirmations.revision)}>Create statement revisions</Button></>}
 </>}
   <Typography component='h2' variant='h6'>Remaining receipt credit</Typography>
   {data.credits?.length?<TableContainer><Table size='small' aria-label='Remaining receipt credit'>
    <TableHead><TableRow><TableCell>Business</TableCell><TableCell align='right'>Remaining credit</TableCell><TableCell>Status</TableCell></TableRow></TableHead>
    <TableBody>{data.credits.map(c=><TableRow key={c.credit_id}>
     <TableCell>{c.business || 'Business name unavailable'}</TableCell><TableCell align='right'>{formatMoney(Number(c.availableCents || 0)/100)}</TableCell>
     <TableCell>{c.receiptBlocked?'Blocked by receipt exception':'Available'}</TableCell>
    </TableRow>)}</TableBody>
   </Table></TableContainer>:<Typography>No held credit.</Typography>}
   <Typography component='h2' variant='h6'>Receipt history</Typography>
   <TableContainer><Table size='small' aria-label='Receipt history'>
    <TableHead><TableRow><TableCell>Date</TableCell><TableCell>Event</TableCell><TableCell>Reason</TableCell></TableRow></TableHead>
    <TableBody>{data.events.map(e=><TableRow key={e.event_id}>
     <TableCell><TimestampText value={e.created_at}/></TableCell><TableCell>{e.kind.replaceAll('_',' ')}</TableCell><TableCell>{e.reason}</TableCell>
    </TableRow>)}</TableBody>
   </Table></TableContainer>
  </>}
  {pending && <ConfirmDialog title={pending.title} description={pending.description} confirmLabel={pending.label} onCancel={()=>setPending(null)} onConfirm={()=>{setPending(null);submit(pending.path,pending.body);}}/>}</Stack>;
}
