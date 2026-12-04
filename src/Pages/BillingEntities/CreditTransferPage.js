import profileRows from '../../Services/profileRows';
import CustomerPicker from '../../Components/Lookups/CustomerPicker';
import ReceiptCreditTransfer,{TransferHistoryTable} from '../Payments/ReceiptCreditTransfer';
import React,{useContext,useEffect,useRef,useState} from 'react';
import {Alert,Stack,TextField,Typography} from '@mui/material';
import {context} from '../../App';
import EntityPicker from '../../Components/BillingEntities/EntityPicker';
import {entitiesCall,entityError} from '../../Services/ApiCalls/BillingEntitiesCalls';
import {fetchCustomerProfileInformation} from '../../Services/ApiCalls/FetchCalls';
import LoadError from '../../Components/LoadError';
import {FormActions,PageHeader,SummaryCard,formatMoney} from '../../Components/Design';
export default function CreditTransferPage({customerData}){
 const {loggedInUser}=useContext(context),{accountID,userID,token}=loggedInUser;const admin=['admin','super admin'].includes((loggedInUser.accessLevel || '').toLowerCase());
 const [form,setForm]=useState({customerId:'',sourceEntityId:null,destinationEntityId:null,retainerId:'',amount:'',reason:''}),[funds,setFunds]=useState([]),[history,setHistory]=useState(null),[historyError,setHistoryError]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[fundsError,setFundsError]=useState(''),[fundsAttempt,setFundsAttempt]=useState(0);const key=useRef(null),flight=useRef(false);
 const load=()=>entitiesCall('/transfers').then(r=>{setHistory(r.transfers || []);setHistoryError('');}).catch(e=>setHistoryError(entityError(e)));
 useEffect(()=>{load();},[]);
 useEffect(()=>{let live=true;setFunds([]);setFundsError('');if(form.customerId)fetchCustomerProfileInformation(accountID,userID,form.customerId,token,null,'retainers').then(data=>{if(!live)return;if(data.status && data.status!==200){setFundsError(data.message || 'Unable to load available credit.');return;}
  const all=profileRows(data.customerRetainersData,'customerRetainers') ?? profileRows(data.accountRetainersData,'accountRetainers') ?? profileRows(data.customerRetainerData,'customerRetainers');
  if(!all)throw new Error('Unable to load available credit.');
  const latest=new Map();all.forEach(r=>{const root=r.parent_retainer_id || r.retainer_id;const old=latest.get(root);if(!old || new Date(r.created_at)>new Date(old.created_at) || (new Date(r.created_at).getTime()===new Date(old.created_at).getTime() && r.retainer_id>old.retainer_id))latest.set(root,r);});setFunds([...latest.values()].filter(r=>r.is_retainer_active && Number(r.current_amount)<0));}).catch(e=>{if(live)setFundsError(entityError(e));});return()=>{live=false;};},[form.customerId,accountID,userID,token,message,fundsAttempt]);
 const change=(k,v)=>{key.current=null;setForm(f=>({...f,[k]:v,...(['customerId','sourceEntityId'].includes(k)?{retainerId:''}:{})}));};
 const chosen=funds.find(r=>r.retainer_id===Number(form.retainerId));
 const submit=async()=>{if(flight.current)return;flight.current=true;setBusy(true);setError('');setMessage('');if(!key.current)key.current=window.crypto.randomUUID();try{const result=await entitiesCall('/transfers','post',{...form,expectedSnapshotId:chosen?.retainer_id},{headers:{'Idempotency-Key':key.current}});setMessage(result.message);key.current=null;setForm(f=>({...f,retainerId:'',amount:'',reason:''}));await load();}catch(e){setError(entityError(e));}finally{flight.current=false;setBusy(false);}};
 return <Stack spacing={2} sx={{maxWidth:1000}}>
  <PageHeader title='Credit transfers between businesses' subtitle='Move unused client funds with paired entries and a reason. This does not record new cash.'/>
  <SummaryCard label='Retainer credit transfer' header={<Typography component='h2' variant='h6'>Retainer credit transfer</Typography>}>
   {error && <Alert severity='error'>{error}</Alert>}{message && <Alert severity='success'>{message}</Alert>}
   {!admin?<Alert severity='info'>Only admins can transfer credit. Managers can view the history.</Alert>:<Stack component='form' spacing={2} onSubmit={e=>{e.preventDefault();submit();}}>
    <CustomerPicker native customerData={customerData}   label='Client' value={form.customerId} InputLabelProps={{shrink:true}} required onChange={value=>change('customerId',value)} />
    <Stack direction={{xs:'column',sm:'row'}} spacing={2}>
     <EntityPicker label='From business' value={form.sourceEntityId} autoSelect={false} helperText='Business the credit comes from' onChange={v=>change('sourceEntityId',v)}/>
     <EntityPicker label='To business' value={form.destinationEntityId} autoSelect={false} helperText={form.sourceEntityId && form.sourceEntityId===form.destinationEntityId ? 'Choose two different businesses' : 'Business that receives the credit'} onChange={v=>change('destinationEntityId',v)}/>
    </Stack>
    {fundsError && <LoadError message={fundsError} onRetry={()=>setFundsAttempt(n=>n+1)}/>}
    <TextField select SelectProps={{native:true}} size='small' disabled={!!fundsError} label='Available credit' value={form.retainerId} InputLabelProps={{shrink:true}} required onChange={e=>change('retainerId',e.target.value)}><option value=''>Choose unused credit</option>{funds.filter(r=>Number(r.billing_entity_id)===Number(form.sourceEntityId)).map(r=><option key={r.retainer_id} value={r.retainer_id}>{r.display_name} — {formatMoney(-Number(r.current_amount))} available</option>)}</TextField>
    <TextField label='Amount to transfer' size='small' type='number' inputProps={{min:0.01,step:0.01,max:chosen?-Number(chosen.current_amount):undefined}} value={form.amount} onChange={e=>change('amount',e.target.value)} required/>
    <TextField label='Reason for transfer' size='small' multiline required value={form.reason} onChange={e=>change('reason',e.target.value)} inputProps={{maxLength:2000}}/>
    <FormActions primaryLabel={busy?'Transferring…':'Transfer credit'} busy={busy} primaryDisabled={busy || !chosen || !form.destinationEntityId || form.sourceEntityId===form.destinationEntityId}/>
   </Stack>}
   <Typography component='h3' variant='subtitle1'>Retainer transfer history</Typography>
   {historyError?<LoadError message={historyError} onRetry={load}/>:!history?<Typography role='status'>Loading transfer history…</Typography>
    :history.length?<TransferHistoryTable title='Retainer transfer history' transfers={history}/>:<Typography>No credit transfers.</Typography>}
  </SummaryCard>
  <ReceiptCreditTransfer customerData={customerData}/>
 </Stack>;
}
