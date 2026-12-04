import { shownAmount } from '../../../utils/moneyInput';
import ActorName from '../../../Components/Workspace/ActorName';
import LoadError from '../../../Components/LoadError';
import React,{useContext,useEffect,useState,useCallback,useRef} from 'react';
import {Alert,LinearProgress,Button,Paper,Stack,TextField,MenuItem,Typography,FormControlLabel,Checkbox,Table,TableBody,TableContainer,TableHead,TableRow,TableCell} from '@mui/material';
import {useNavigate,useLocation} from 'react-router-dom';
import {context} from '../../../App';
import {duplicatesCall} from '../../../Services/ApiCalls/LedgerReviewCalls';
import PageHeader from '../../../Components/Design/PageHeader';
import ConfirmDialog from '../../../Components/Dialogs/ConfirmDialog';
import {SummaryCard} from '../../../Components/Design/SummaryCard';
import {DetailSection} from '../../../Components/Design/DetailSection';
import {EmptyState,SectionSkeleton} from '../../../Components/Design/AsyncState';
import {formatDate,formatMoney,TimestampText} from '../../../Components/Design/gridFormatters';
// Display labels for the Record kind choices; the values sent stay as they are.
const KIND_LABELS={transaction:'Work entry',payment:'Payment',writeoff:'Write-off',retainer:'Retainer',payment_receipt:'Receipt'};
const kindLabel=kind=>KIND_LABELS[kind] || kind;
// A record's own date is a calendar day. A record without one shows the local day it was created, with the time.
const recordDay=row=>{
 const day=row.transaction_date || row.payment_date || row.writeoff_date || row.receipt_date;
 return day?formatDate(day,{calendarDate:true}):<TimestampText value={row.created_at}/>;
};
const details=(row,kind)=>row ? <>{kind==='writeoff'?'Write-off':kind==='retainer'?'Deposit':'Amount'} {formatMoney(
 kind==='writeoff'?shownAmount(row.writeoff_amount ?? row.amount):kind==='retainer'?shownAmount(row.starting_amount ?? row.amount):row.total_transaction ?? row.payment_amount ?? row.amount)}; date {recordDay(row)}; {row.payment_reference_number || row.reference || row.detailed_work_description || row.writeoff_reason || row.display_name || ''}</>:'Record no longer present';
export default function PossibleDuplicates(){
 const {accountID,userID,accessLevel}=useContext(context).loggedInUser;const navigate=useNavigate();const location=useLocation();
 const admin=['admin','super admin'].includes((accessLevel || '').toLowerCase());
 const [rows,setRows]=useState(null),[reason,setReason]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[all,setAll]=useState(false),[confirm,setConfirm]=useState(null);
 const [manual,setManual]=useState({kind:'transaction',recordId:'',canonicalId:''});
 const [selected,setSelected]=useState(Number(new URLSearchParams(location.search).get('duplicateId')) || null);
 // A failed list read replaces the results; the empty message needs a successful answer.
 const [loadError,setLoadError]=useState(''),[loaded,setLoaded]=useState(false);const revision=useRef(0);
 const load=useCallback(async()=>{const mine=++revision.current;setLoaded(false);setLoadError('');const r=await duplicatesCall({accountID,userID,status:all?'all':'open'});if(mine!==revision.current)return;if(r.status!==200)setLoadError(r.message || 'Possible duplicates could not be loaded.');else{setRows(r.duplicates);setLoadError('');setLoaded(true);}},[accountID,userID,all]);
 useEffect(()=>{load();},[load]);
 // A failed removal is reported in its confirmation dialog; scan, flag and dismiss failures stay on the page.
 const [removalError,setRemovalError]=useState('');
 const act=async(operation,extra={},removal=false)=>{if(busy || !reason.trim())return;const fail=removal?setRemovalError:setError;setBusy(true);fail('');setNotice('');
  const r=await duplicatesCall({accountID,userID,operation,...extra,body:{...extra.body,reason:reason.trim()}});
  if(r.status!==200)fail(r.message);else{setNotice(r.message || 'Duplicate flagged.');setReason('');setConfirm(null);await load();}setBusy(false);
 };
 const askToRemove=id=>{setRemovalError('');setConfirm(id);};
 const current=rows?.find(r=>r.duplicate_id===selected);
 const confirming=admin && !!current && confirm===current.duplicate_id;
 return <Stack spacing={2}>
  <PageHeader title='Possible duplicates'/>
  <Typography>Review both records before removing an entry. Flags and dismissals leave balances unchanged. Removal recalculates affected work, payments and available retainers.</Typography>
  {error && <Alert severity='error'>{error}</Alert>}{notice && <Alert severity='success'>{notice}</Alert>}
  <SummaryCard label='Scan and flag'>
   <TextField label='Reason' required multiline size='small' value={reason} inputProps={{maxLength:2000}} disabled={busy} onChange={e=>{setReason(e.target.value);setConfirm(null);}} />
   <Stack direction='row' useFlexGap flexWrap='wrap' alignItems='center' justifyContent='space-between' gap={1.5}>
    <Button variant='contained' disabled={busy || !reason.trim()} onClick={()=>act('scan')}>Scan for possible duplicates</Button>
    <FormControlLabel label='Include resolved reviews' control={<Checkbox size='small' checked={all} onChange={e=>setAll(e.target.checked)} />} />
   </Stack>
   <Typography variant='subtitle1' component='h2' fontWeight={600}>Flag an entry for review</Typography>
   <Stack direction='row' useFlexGap flexWrap='wrap' alignItems='center' gap={1.5}>
    <TextField select size='small' label='Record kind' value={manual.kind} onChange={e=>setManual({...manual,kind:e.target.value})} sx={{minWidth:180}}>{['transaction','payment','writeoff','retainer','payment_receipt'].map(k=><MenuItem key={k} value={k}>{KIND_LABELS[k]}</MenuItem>)}</TextField>
    <TextField size='small' label='Record ID' value={manual.recordId} onChange={e=>setManual({...manual,recordId:e.target.value})} />
    <TextField size='small' label='Original record ID (optional)' value={manual.canonicalId} onChange={e=>setManual({...manual,canonicalId:e.target.value})} sx={{minWidth:240}} />
    <Button variant='outlined' disabled={busy || !reason.trim() || !/^[1-9]\d*$/.test(manual.recordId) || (!!manual.canonicalId && !/^[1-9]\d*$/.test(manual.canonicalId))} onClick={()=>act('flag',{body:{...manual,canonicalId:manual.canonicalId || undefined}})}>Flag possible duplicate</Button>
   </Stack>
  </SummaryCard>
  {loadError ? <LoadError message={loadError} onRetry={load}/> : <>
  {!loaded && (rows ? <LinearProgress /> : <SectionSkeleton label='Loading possible duplicates' />)}
  {rows?.length>0 && <TableContainer component={Paper} variant='outlined' sx={{maxHeight:480,borderRadius:2}}>
   <Table size='small' stickyHeader aria-label='Possible duplicate reviews' sx={{fontVariantNumeric:'tabular-nums'}}><TableHead><TableRow>{['Review','Client / kind','Candidate','Original','Status'].map(t=><TableCell key={t}>{t}</TableCell>)}</TableRow></TableHead><TableBody>{rows.map(r=><TableRow key={r.duplicate_id} hover selected={selected===r.duplicate_id}>
    <TableCell><Button variant='outlined' sx={{whiteSpace:'nowrap'}} onClick={()=>{setSelected(r.duplicate_id);setConfirm(null);}}>Review #{r.duplicate_id}</Button></TableCell><TableCell>{r.customer_name || 'Client name not recorded'} / {kindLabel(r.kind)}</TableCell><TableCell>#{r.record_id}: {details(r.record,r.kind)}</TableCell><TableCell>{r.canonical_id ? <>#{r.canonical_id}: {details(r.canonical,r.kind)}</>:'Not specified'}</TableCell><TableCell>{r.status}{r.locked_invoice_number && ` · Sent — locked ${r.locked_invoice_number}`}</TableCell>
   </TableRow>)}</TableBody></Table>
  </TableContainer>}
  {loaded && !rows?.length && <EmptyState title='No possible duplicates in this view.'/>}
  {current && <Stack spacing={1}>
   <Typography variant='h6' component='h2'>Review #{current.duplicate_id}: {current.reason}</Typography>
   {current.locked_invoice_number && <Alert severity='info'>Sent records cannot be removed. Open the invoice exception workflow to review available corrections. Bounced-check exceptions permit payment reversal only.
    <Button variant='outlined' onClick={()=>navigate(`/billing/invoices/${current.locked_invoice_id}/payments`)}>Open invoice history</Button>
   </Alert>}
   {current.kind==='payment_receipt' && <Alert severity='info'>Receipt money is preserved. Open the receipt for an admin to correct or cancel the complete payment.<Button variant='outlined' onClick={()=>navigate('/payments/receipts/'+current.record_id)}>Open receipt</Button></Alert>}
   {current.status==='open' && <Stack direction='row' useFlexGap flexWrap='wrap' gap={1}>
    <Button variant='outlined' disabled={busy || !reason.trim()} onClick={()=>act('resolve',{duplicateID:current.duplicate_id,body:{action:'dismiss'}})}>Not a duplicate</Button>
    {admin && <Button variant='outlined' color='error' disabled={busy || !reason.trim() || !!current.locked_invoice_number || !current.record || current.kind==='payment_receipt'} onClick={()=>askToRemove(current.duplicate_id)}>Remove duplicate</Button>}
   </Stack>}
   {!admin && <Alert severity='info'>Only admins may remove a duplicate that affects money.</Alert>}
   {confirming && <ConfirmDialog title='Remove duplicate' confirmLabel='Confirm removal' busy={busy}
    description={<>Remove {kindLabel(current.kind).toLowerCase()} #{current.record_id}? This reverses its effect on the ledger and preserves this review history.{removalError && <Typography component='span' role='alert' display='block' color='error' sx={{mt:1}}>{removalError}</Typography>}</>}
    onCancel={()=>setConfirm(null)} onConfirm={()=>act('resolve',{duplicateID:current.duplicate_id,body:{action:'remove'}},true)}/>}
   <DetailSection title='Review history'>
    {(current.history || []).map(e=><Typography key={e.history_id}><TimestampText value={e.created_at} /> · <ActorName id={e.actor_id} name={e.actor_name}/> · {e.action} · {e.reason}</Typography>)}
   </DetailSection>
  </Stack>}
  </>}
 </Stack>;
}
