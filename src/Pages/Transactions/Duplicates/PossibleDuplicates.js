import ActorName from '../../../Components/Workspace/ActorName';
import LoadError from '../../../Components/LoadError';
import React,{useContext,useEffect,useState,useCallback,useRef} from 'react';
import {Alert,Button,Stack,TextField,MenuItem,Typography,FormControlLabel,Checkbox,Table,TableBody,TableHead,TableRow,TableCell} from '@mui/material';
import {useNavigate,useLocation} from 'react-router-dom';
import {context} from '../../../App';
import {duplicatesCall} from '../../../Services/ApiCalls/LedgerReviewCalls';
const details=row=>row ? `Amount ${row.total_transaction ?? row.payment_amount ?? row.writeoff_amount ?? row.starting_amount ?? row.amount}; date ${String(row.transaction_date || row.payment_date || row.writeoff_date || row.receipt_date || row.created_at).slice(0,10)}; ${row.payment_reference_number || row.reference || row.detailed_work_description || row.writeoff_reason || row.display_name || ''}`:'Record no longer present';
export default function PossibleDuplicates(){
 const {accountID,userID,accessLevel}=useContext(context).loggedInUser;const navigate=useNavigate();const location=useLocation();
 const admin=['admin','super admin'].includes((accessLevel || '').toLowerCase());
 const [rows,setRows]=useState([]),[reason,setReason]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[all,setAll]=useState(false),[confirm,setConfirm]=useState(null);
 const [manual,setManual]=useState({kind:'transaction',recordId:'',canonicalId:''});
 const [selected,setSelected]=useState(Number(new URLSearchParams(location.search).get('duplicateId')) || null);
 // A failed list read replaces the results; the empty message needs a successful answer.
 const [loadError,setLoadError]=useState(''),[loaded,setLoaded]=useState(false);const revision=useRef(0);
 const load=useCallback(async()=>{const mine=++revision.current;setLoaded(false);const r=await duplicatesCall({accountID,userID,status:all?'all':'open'});if(mine!==revision.current)return;if(r.status!==200)setLoadError(r.message || 'Possible duplicates could not be loaded.');else{setRows(r.duplicates);setLoadError('');setLoaded(true);}},[accountID,userID,all]);
 useEffect(()=>{load();},[load]);
 const act=async(operation,extra={})=>{if(busy || !reason.trim())return;setBusy(true);setError('');setNotice('');
  const r=await duplicatesCall({accountID,userID,operation,...extra,body:{...extra.body,reason:reason.trim()}});
  if(r.status!==200)setError(r.message);else{setNotice(r.message || 'Duplicate flagged.');setReason('');setConfirm(null);await load();}setBusy(false);
 };
 const current=rows.find(r=>r.duplicate_id===selected);
 return <Stack spacing={2}>
  <Typography variant='h4'>Possible duplicates</Typography>
  <Typography>Review both records before removing an entry. Flags and dismissals leave balances unchanged. Removal recalculates affected work, payments and available retainers.</Typography>
  {error && <Alert severity='error'>{error}</Alert>}{notice && <Alert severity='success'>{notice}</Alert>}
  <TextField label='Reason' required multiline value={reason} inputProps={{maxLength:2000}} disabled={busy} onChange={e=>{setReason(e.target.value);setConfirm(null);}} />
  <Button disabled={busy || !reason.trim()} onClick={()=>act('scan')}>Scan for possible duplicates</Button>
  <FormControlLabel label='Include resolved reviews' control={<Checkbox checked={all} onChange={e=>setAll(e.target.checked)} />} />
  <Typography variant='h6'>Flag an entry for review</Typography>
  <Stack direction='row' spacing={2}>
   <TextField select label='Record kind' value={manual.kind} onChange={e=>setManual({...manual,kind:e.target.value})}>{['transaction','payment','writeoff','retainer','payment_receipt'].map(k=><MenuItem key={k} value={k}>{k==='payment_receipt'?'Receipt':k}</MenuItem>)}</TextField>
   <TextField label='Record ID' value={manual.recordId} onChange={e=>setManual({...manual,recordId:e.target.value})} />
   <TextField label='Original record ID (optional)' value={manual.canonicalId} onChange={e=>setManual({...manual,canonicalId:e.target.value})} />
   <Button disabled={busy || !reason.trim() || !/^[1-9]\d*$/.test(manual.recordId) || (!!manual.canonicalId && !/^[1-9]\d*$/.test(manual.canonicalId))} onClick={()=>act('flag',{body:{...manual,canonicalId:manual.canonicalId || undefined}})}>Flag possible duplicate</Button>
  </Stack>
  {loadError ? <LoadError message={loadError} onRetry={load}/> : <>
  <Table size='small'><TableHead><TableRow>{['Review','Customer / Kind','Candidate','Original','Status'].map(t=><TableCell key={t}>{t}</TableCell>)}</TableRow></TableHead><TableBody>{rows.map(r=><TableRow key={r.duplicate_id} selected={selected===r.duplicate_id}>
   <TableCell><Button onClick={()=>{setSelected(r.duplicate_id);setConfirm(null);}}>Review #{r.duplicate_id}</Button></TableCell><TableCell>{r.customer_name || 'Client name not recorded'} / {r.kind==='payment_receipt'?'Receipt':r.kind}</TableCell><TableCell>#{r.record_id}: {details(r.record)}</TableCell><TableCell>{r.canonical_id ? `#${r.canonical_id}: ${details(r.canonical)}`:'Not specified'}</TableCell><TableCell>{r.status}{r.locked_invoice_number && ` · Sent — locked ${r.locked_invoice_number}`}</TableCell>
  </TableRow>)}</TableBody></Table>
  {loaded && !rows.length && <Typography>No possible duplicates in this view.</Typography>}
  {current && <Stack spacing={1}>
   <Typography variant='h6'>Review #{current.duplicate_id}: {current.reason}</Typography>
   {current.locked_invoice_number && <Alert severity='info'>Sent records cannot be removed. Open the invoice exception workflow to review available corrections. Bounced-check exceptions permit payment reversal only.
    <Button onClick={()=>navigate(`/billing/invoices/${current.locked_invoice_id}/payments`)}>Open invoice history</Button>
   </Alert>}
   {current.kind==='payment_receipt' && <Alert severity='info'>Receipt money is preserved. Open the receipt for an admin to correct or cancel the complete payment.<Button onClick={()=>navigate('/payments/receipts/'+current.record_id)}>Open receipt</Button></Alert>}
   {current.status==='open' && <Stack direction='row'>
    <Button disabled={busy || !reason.trim()} onClick={()=>act('resolve',{duplicateID:current.duplicate_id,body:{action:'dismiss'}})}>Not a duplicate</Button>
    {admin && <Button disabled={busy || !reason.trim() || !!current.locked_invoice_number || !current.record || current.kind==='payment_receipt'} onClick={()=>setConfirm(current.duplicate_id)}>Remove duplicate</Button>}
   </Stack>}
   {!admin && <Alert severity='info'>Only admins may remove a duplicate that affects money.</Alert>}
   {admin && confirm===current.duplicate_id && <Alert severity='warning'>Remove {current.kind} #{current.record_id}? This reverses its effect on the ledger and preserves this review history.
    <Button disabled={busy} onClick={()=>act('resolve',{duplicateID:current.duplicate_id,body:{action:'remove'}})}>Confirm removal</Button><Button onClick={()=>setConfirm(null)}>Cancel</Button>
   </Alert>}
   <Typography variant='h6'>Review history</Typography>
   {(current.history || []).map(e=><Typography key={e.history_id}>{new Date(e.created_at).toLocaleString()} · <ActorName id={e.actor_id} name={e.actor_name}/> · {e.action} · {e.reason}</Typography>)}
  </Stack>}
  </>}
 </Stack>;
}
