import CustomerPicker from '../../Components/Lookups/CustomerPicker';
import React,{useContext,useEffect,useRef,useState} from 'react';
import {Alert,Button,Grid,Stack,TextField,Typography,Table,TableBody,TableCell,TableContainer,TableHead,TableRow} from '@mui/material';
import {Link as RouterLink,useSearchParams} from 'react-router-dom';
import {context} from '../../App';
import {BusinessScopePicker,FilterToolbar,PageHeader,StatTile,StatTileGroup,formatMoney} from '../../Components/Design';
import {isAdjustmentAdmin} from '../../Components/AdminAdjustment';
import {correctionCall,correctionError} from '../../Services/ApiCalls/CorrectionCalls';
import {PAYMENT_METHODS} from '../Payments/paymentMethods';
const initialForm = () => ({amount:'',date:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Phoenix',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),method:'check',reference:'',reason:''});

export default function CreditsPage({customerData}){
 const [searchParams]=useSearchParams();
 const {loggedInUser}=useContext(context),admin=isAdjustmentAdmin(loggedInUser.accessLevel);
 const [client,setClient]=useState(searchParams.get('customerId') || ''),[entity,setEntity]=useState(searchParams.get('entityId') || null),[data,setData]=useState(null),[credit,setCredit]=useState(null),[form,setForm]=useState(initialForm),[review,setReview]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[refresh,setRefresh]=useState(0);
 const key=useRef(null),flight=useRef(false),summary=useRef(null);
 useEffect(()=>{if(review)summary.current?.focus();},[review]);
 useEffect(()=>{let live=true;setError('');setData(null);setCredit(null);setReview(false);key.current=null;if(client && entity)correctionCall(`/credits?customerId=${client}&entityId=${entity}`).then(r=>{if(live)setData(r);}).catch(e=>{if(live)setError(correctionError(e));});return()=>{live=false;};},[client,entity,refresh]);
 const change=(k,value)=>{setForm(f=>({...f,[k]:value}));setReview(false);key.current=null;};
 const cancel = () => {
  setCredit(null);
  setReview(false);
  setForm(initialForm());
  setError('');
  setMessage('');
  key.current = null;
 };
 const valid=credit && /^\d+(\.\d{1,2})?$/.test(form.amount) && Number(form.amount)>0 && Math.round(Number(form.amount)*100)<=credit.availableCents && form.reason.trim() && form.date && (form.method==='cash' || form.reference.trim());
 const submit=async()=>{if(flight.current || !valid || !admin)return;flight.current=true;setBusy(true);setError('');key.current ||= window.crypto.randomUUID();try{const r=await correctionCall(`/credits/${credit.credit_id}/refunds`,'post',{...form,entityId:entity,ledgerFingerprint:data.ledgerFingerprint},key.current);setMessage(`${r.message} Remaining credit $${r.remainingCredit}.`);setForm(f=>({...f,amount:'',reason:'',reference:''}));setRefresh(n=>n+1);}catch(e){setError(correctionError(e));}finally{flight.current=false;setBusy(false);}};
 const credits=data?.credits;
 const availableCents=credits?.reduce((sum,c)=>sum+(c.receiptBlocked?0:Number(c.availableCents)),0);
 const blockedCents=credits?.reduce((sum,c)=>sum+(c.receiptBlocked?Number(c.availableCents):0),0);
 const feedback = <>{error && <Alert severity='error'>{error}<Button variant='outlined' disabled={busy} onClick={()=>{setRefresh(n=>n+1);setError('');}}>Refresh available credit</Button></Alert>}{message && <Alert severity='success'>{message}</Alert>}</>;
 return <Stack spacing={2}>
 <PageHeader title='Client credits and refunds' actions={<Button variant='outlined' component={RouterLink} to='/payments/refunds'>Refund history</Button>}/>
 <StatTileGroup>
  <StatTile hero title='Available credit' value={formatMoney(availableCents/100)} explanation='Remaining credit on unblocked records for the selected client and business.'/>
  <StatTile title='Blocked credit' value={formatMoney(blockedCents/100)} explanation='Remaining credit blocked by a receipt exception.'/>
  <StatTile title='Credit records' value={credits?.length ?? '—'} explanation='Number of credit records for the selected client and business, including blocked records.'/>
 </StatTileGroup>
 <FilterToolbar>
  <CustomerPicker native size='small' sx={{width:260,maxWidth:'100%'}} customerData={customerData} InputLabelProps={{shrink:true}} label='Credit client' value={client} disabled={busy} onChange={value=>{setClient(value);setMessage('');}} />
  <BusinessScopePicker label='Credit business' disabled={busy} all value={entity} onChange={v=>{if(!busy)setEntity(v);}}/>
 </FilterToolbar>
 {!credit && feedback}{!admin && <Alert severity='info'>Only admins may refund client credit. Records remain available.</Alert>}
 {!entity && <Alert severity='info'>Choose a business to view client credits.</Alert>}
 {client && entity && !data && !error && <Typography role='status'>Loading client credits…</Typography>}
 {credits?.length===0 && <Typography>No credits for this client and business.</Typography>}
 <TableContainer><Table size='small' aria-label='Client credits'>
  <TableHead><TableRow><TableCell>Credit</TableCell><TableCell>Source</TableCell><TableCell align='right'>Remaining credit</TableCell><TableCell>Action</TableCell></TableRow></TableHead>
  <TableBody>{data?.credits.map(c=><TableRow key={c.credit_id}>
   <TableCell>Credit #{c.credit_id}</TableCell><TableCell>{c.kind==='held_receipt'?`Receipt #${c.origin_receipt_id}`:c.derivation_label || 'Issued statement credit'}</TableCell>
   <TableCell align='right'>{formatMoney(c.availableCents/100)}{c.receiptBlocked && ' (blocked by receipt exception)'}</TableCell>
   <TableCell>{admin && !c.receiptBlocked && c.availableCents>0 && <Button size='small' variant='outlined' disabled={busy} onClick={()=>{setCredit(c);setReview(false);key.current=null;}}>Refund credit #{c.credit_id}</Button>}</TableCell>
  </TableRow>)}</TableBody>
 </Table></TableContainer>
 {admin && credit && <Stack useFlexGap spacing={2}><Typography variant='h6'>Refund credit #{credit.credit_id}</Typography>
  <Grid container spacing={2}>
    <Grid item xs={12} sm={6}>
      <TextField fullWidth variant='outlined' size='small' label='Refund amount' value={form.amount} disabled={busy} onChange={e=>change('amount',e.target.value)}/>
    </Grid>
    {Math.round(Number(form.amount)*100)>credit.availableCents && (
      <Grid item xs={12}>
        <Alert severity='error'>Refund exceeds available credit.</Alert>
      </Grid>
    )}
    <Grid item xs={12} sm={6}>
      <TextField fullWidth variant='outlined' size='small' label='Refund date' type='date' InputLabelProps={{shrink:true}} value={form.date} disabled={busy} onChange={e=>change('date',e.target.value)}/>
    </Grid>
    <Grid item xs={12} sm={6}>
      <TextField fullWidth variant='outlined' size='small' select SelectProps={{native:true}} label='Refund method' value={form.method} disabled={busy} onChange={e=>change('method',e.target.value)}>{PAYMENT_METHODS.map(m=><option key={m.value} value={m.value}>{m.label}</option>)}</TextField>
    </Grid>
    <Grid item xs={12} sm={6}>
      <TextField fullWidth variant='outlined' size='small' label='Refund reference' value={form.reference} disabled={busy} onChange={e=>change('reference',e.target.value)}/>
    </Grid>
    <Grid item xs={12}>
      <TextField fullWidth variant='outlined' size='small' label='Refund reason' required multiline inputProps={{maxLength:2000}} value={form.reason} disabled={busy} onChange={e=>change('reason',e.target.value)}/>
    </Grid>
  </Grid>
  {/* Review refund stays mounted (only its variant changes) so it never drops focus; once reviewed, Record refund is the one contained action and focus moves to the summary, whose next tab stop is Record refund. */}{feedback}
 <Stack direction='row' justifyContent='flex-end' spacing={1}>
  <Button variant='text' disabled={busy} onClick={cancel}>Cancel</Button>
  <Button variant={review?'outlined':'contained'} disabled={!valid || busy} onClick={()=>setReview(true)}>Review refund</Button></Stack>{review && <Alert ref={summary} tabIndex={-1} severity='warning' action={<Button variant='contained' size='small' disabled={busy} onClick={submit}>Record refund</Button>}>Record ${Number(form.amount).toFixed(2)} as money returned. Available after: ${(credit.availableCents/100-Number(form.amount)).toFixed(2)}. {credit.kind==='held_receipt'?'Invoice debt stays unchanged.':'Issued credit moves toward zero.'}</Alert>}</Stack>}
 </Stack>;
}
