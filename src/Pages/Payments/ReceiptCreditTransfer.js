import { EmptyState, SectionSkeleton } from '../../Components/Design/AsyncState';
import CustomerPicker from '../../Components/Lookups/CustomerPicker';
import React,{useContext,useEffect,useRef,useState} from 'react';
import {LinearProgress,Alert,Button,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,TextField,Typography} from '@mui/material';
import {context} from '../../App';
import EntityPicker from '../../Components/BillingEntities/EntityPicker';
import {creditCall,receiptError} from '../../Services/ApiCalls/ReceiptCalls';
import LoadError from '../../Components/LoadError';
import {FormActions,SummaryCard,TimestampText,formatMoney} from '../../Components/Design';

export function TransferHistoryTable({title,transfers,receiptCredit=false}){
 return <TableContainer><Table size='small' aria-label={title}>
  <TableHead><TableRow>
   <TableCell>Date</TableCell><TableCell>Client</TableCell><TableCell>From business</TableCell><TableCell>To business</TableCell>
   <TableCell align='right'>Amount</TableCell><TableCell>Reason</TableCell>{receiptCredit && <TableCell>Receipt</TableCell>}
  </TableRow></TableHead>
  <TableBody>{transfers.map(t=><TableRow key={receiptCredit?t.event_id:t.transfer_id}>
   <TableCell><TimestampText value={t.created_at}/></TableCell>
   <TableCell>{t.client_name || (t.customer_id && `Client ${t.customer_id}`)}</TableCell>
   <TableCell>{t.source_name || (t.billing_entity_id && `Business ${t.billing_entity_id}`)}</TableCell>
   <TableCell>{t.destination_name || (t.destination_entity_id && `Business ${t.destination_entity_id}`)}</TableCell>
   <TableCell align='right'>{formatMoney(t.amount)}</TableCell><TableCell>{t.reason}</TableCell>
   {receiptCredit && <TableCell>Receipt #{t.origin_receipt_id}</TableCell>}
  </TableRow>)}</TableBody>
 </Table></TableContainer>;
}

export default function ReceiptCreditTransfer({customerData}){
 const {loggedInUser}=useContext(context),admin=['admin','super admin'].includes((loggedInUser.accessLevel || '').toLowerCase());
 const [form,setForm]=useState({customerId:'',sourceEntityId:null,destinationEntityId:null,creditId:'',amount:'',reason:''}),[state,setState]=useState(null),[history,setHistory]=useState(null),[historyError,setHistoryError]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);const key=useRef(null),flight=useRef(false);
 const [creditError,setCreditError]=useState(''),[attempt,setAttempt]=useState(0);
 const [historyLoading,setHistoryLoading]=useState(true);
 const historyLoad=()=>{setHistoryLoading(true);setHistoryError('');return creditCall('/transfers').then(r=>{setHistory(r.transfers || []);setHistoryError('');}).catch(e=>setHistoryError(receiptError(e))).finally(()=>setHistoryLoading(false));};
 useEffect(()=>{historyLoad();},[]);
 useEffect(()=>{let live=true;setState(null);setCreditError('');if(form.customerId && form.sourceEntityId)creditCall(`?customerId=${form.customerId}&entityId=${form.sourceEntityId}`).then(r=>{if(live)setState(r);}).catch(e=>{if(live)setCreditError(receiptError(e));});return()=>{live=false;};},[form.customerId,form.sourceEntityId,attempt]);
 const refreshFunds=()=>{setState(null);setAttempt(n=>n+1);};
 const change=(k,value)=>{key.current=null;setForm(f=>({...f,[k]:value,...(['customerId','sourceEntityId'].includes(k)?{creditId:''}:{})}));};
 const credit=state?.credits.find(c=>String(c.credit_id)===form.creditId),amount=Math.round(Number(form.amount)*100);
 const valid=credit && /^\d+(\.\d{1,2})?$/.test(form.amount) && amount>0 && amount<=credit.availableCents && form.reason.trim() && form.destinationEntityId && form.destinationEntityId!==form.sourceEntityId;
 const submit=async()=>{if(flight.current || !valid)return;flight.current=true;setBusy(true);setError('');key.current ||= window.crypto.randomUUID();try{const r=await creditCall('/transfers','post',{...form,ledgerFingerprint:state.ledgerFingerprint},key.current);setMessage(r.message);refreshFunds();setForm(f=>({...f,creditId:'',amount:'',reason:''}));key.current=null;await historyLoad();}catch(e){setError(receiptError(e));}finally{flight.current=false;setBusy(false);}};
 return <SummaryCard label='Receipt credit transfer' header={<Typography component='h2' variant='h6'>Receipt credit transfer</Typography>}>
  {creditError && <LoadError message={creditError} onRetry={()=>setAttempt(n=>n+1)} />}
  {error && <Alert severity='error'>{error}<Button variant='outlined' onClick={()=>{setMessage('');refreshFunds();key.current=null;}}>Refresh available receipt credit</Button></Alert>}{message && <Alert severity='success'>{message}</Alert>}
  {admin && <Stack spacing={2}>
   <CustomerPicker native size='small' customerData={customerData} InputLabelProps={{shrink:true}} label='Receipt credit client' value={form.customerId} onChange={value=>change('customerId',value)} />
   <Stack direction={{xs:'column',sm:'row'}} spacing={2}>
    <EntityPicker label='Receipt credit from business' autoSelect={false} value={form.sourceEntityId} helperText='Business the credit comes from' onChange={v=>change('sourceEntityId',v)}/>
    <EntityPicker label='Receipt credit to business' autoSelect={false} value={form.destinationEntityId} helperText={form.sourceEntityId && form.sourceEntityId===form.destinationEntityId ? 'Choose two different businesses' : 'Business that receives the credit'} onChange={v=>change('destinationEntityId',v)}/>
   </Stack>
   <TextField variant='outlined' size='small' select SelectProps={{native:true}} InputLabelProps={{shrink:true}} label='Unused receipt credit' disabled={!state} value={form.creditId} onChange={e=>change('creditId',e.target.value)}><option value=''>Choose credit</option>{state?.credits.filter(c=>c.kind==='held_receipt' && !c.receiptBlocked && c.availableCents>0).map(c=><option key={c.credit_id} value={c.credit_id}>Receipt #{c.origin_receipt_id} · {formatMoney(c.availableCents/100)} available</option>)}</TextField>
   <TextField variant='outlined' size='small' label='Receipt credit transfer amount' value={form.amount} onChange={e=>change('amount',e.target.value)}/>
   <TextField variant='outlined' size='small' label='Receipt credit transfer reason' value={form.reason} onChange={e=>change('reason',e.target.value)}/>
   {credit && amount>credit.availableCents && <Alert severity='info'>Amount exceeds available receipt credit.</Alert>}
   <FormActions primaryLabel='Transfer receipt credit' primaryType='button' onPrimary={submit} primaryDisabled={busy || !valid}/>
  </Stack>}
  <Typography component='h3' variant='subtitle1'>Receipt credit transfer history</Typography>
  {historyLoading && history && <LinearProgress />}
  {historyError?<LoadError message={historyError} onRetry={historyLoad}/>:!history?<SectionSkeleton label='Loading receipt credit history' />
   :history.length?<TransferHistoryTable title='Receipt credit transfer history' transfers={history} receiptCredit/>:<EmptyState title='No receipt credit transfers.' />}
 </SummaryCard>;
}
