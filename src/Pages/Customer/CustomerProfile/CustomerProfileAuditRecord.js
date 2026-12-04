import { SectionSkeleton, EmptyState } from '../../../Components/Design/AsyncState';
import { useContext, useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, CircularProgress, LinearProgress, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { context } from '../../../App';
import { auditRecordAccessNotice, canAccessAuditRecord } from '../../../Routes/AuditRecordProtectedAccess';
import AccessDeniedNotice from '../../../Components/Design/AccessDeniedNotice';
import { fetchAuditRecord, fetchPrintedRecords, printAuditRecord, openAuditRecord, verifyAuditRecord } from '../../../Services/ApiCalls/AuditRecordCalls';
import LoadError from '../../../Components/LoadError';
import { formatDate, formatMoney } from '../../../Components/Design/gridFormatters';

export const auditTime=v=>new Intl.DateTimeFormat('en-US',{timeZone:'America/Phoenix',dateStyle:'medium',timeStyle:'short'}).format(new Date(v));
const recordLabel=type=>type==='client'?'Client record':'Full evidence record';
// The record is client-wide: no request names a business, because a business filter leaves entries out.
export default function CustomerProfileAuditRecord({profileData}) {
   const {loggedInUser}=useContext(context);
   const customerID=profileData?.customerData?.customerData?.customer_id;
   const {accountID,userID}=loggedInUser;
   const allowed=canAccessAuditRecord(loggedInUser);
   const ids=useMemo(()=>({customerID,accountID,userID}),[customerID,accountID,userID]);
   const [recordType,setRecordType]=useState('client');
   const [range,setRange]=useState({startDate:'',endDate:''});
   const [filter,setFilter]=useState({startDate:'',endDate:'',offset:0,limit:25});
   const [result,setResult]=useState(null),[printed,setPrinted]=useState({records:[],total:0});
   const data=result?.ids===ids ? result.history : null;
   // The offset of the page on screen; filter.offset is the page requested, which may still be loading.
   const shownOffset=result?.offset ?? 0;
   const [recordOffset,setRecordOffset]=useState(0),[refresh,setRefresh]=useState(0);
   const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[verification,setVerification]=useState('');
   const [loadError,setLoadError]=useState(''),[preparing,setPreparing]=useState(false);
   useEffect(()=>{
      let active=true;
      if(!allowed || !customerID)return undefined;
      setLoading(true);setError('');setLoadError('');
      const offset=filter.offset;
      Promise.all([fetchAuditRecord(ids,filter),fetchPrintedRecords(ids,recordOffset)])
         .then(([history,records])=>{if(active){setResult({history,ids,offset});setPrinted(records);}})
         .catch(e=>{if(active){setResult(null);setLoadError(e.response?.data?.message || e.message || 'Unable to load Audit Record.');}})
         .finally(()=>{if(active)setLoading(false);});
      return ()=>{active=false;};
   },[ids,allowed,customerID,filter,recordOffset,refresh]);
   const action=async fn=>{setBusy(true);setError('');try{await fn();}catch(e){setError(e.response?.data?.message || e.message || 'Unable to complete request.');}finally{setBusy(false);}};
   if(!allowed)return <AccessDeniedNotice accessLevel={loggedInUser.accessLevel}>{auditRecordAccessNotice}</AccessDeniedNotice>;
   const apply=()=>{if(range.startDate && range.endDate && range.startDate>range.endDate){setError('Start date must not be after end date.');return;}setFilter({...range,offset:0,limit:25});};
   const print=()=>action(async()=>{
      setPreparing(true);
      let result;
      // The indicator covers creating the record only; opening the saved PDF keeps the buttons disabled through `busy`.
      try{result=await printAuditRecord(ids,{startDate:filter.startDate,endDate:filter.endDate,recordType});}
      finally{setPreparing(false);}
      setRefresh(n=>n+1);await openAuditRecord(ids,result.record.record_id);
   });
   return <Box sx={{pt:2}}><Stack spacing={2}>
      <Typography variant='h6'>Audit record</Typography>
      <Typography variant='caption'>This record covers all of this client's businesses.</Typography>
      <Typography variant='body2'>Account history from saved records. All times America/Phoenix. Drafts remain editable; finalize means sent and locked.</Typography>
      <Stack direction='row' spacing={1} flexWrap='wrap'>
         <TextField size='small' label='From' type='date' value={range.startDate} onChange={e=>setRange({...range,startDate:e.target.value})} InputLabelProps={{shrink:true}} />
         <TextField size='small' label='Through' type='date' value={range.endDate} onChange={e=>setRange({...range,endDate:e.target.value})} InputLabelProps={{shrink:true}} />
         <Button variant='outlined' onClick={apply} disabled={busy} aria-busy={preparing}>Apply dates</Button>
         <TextField select size='small' label='Print option' value={recordType} onChange={e=>setRecordType(e.target.value)} SelectProps={{native:true}}><option value='client'>Client record</option><option value='full_evidence'>Full evidence record</option></TextField>
         <Button variant='outlined' onClick={print} disabled={loading || busy || !data || !!loadError} aria-busy={preparing} startIcon={preparing ? <CircularProgress size={16} aria-hidden='true' /> : undefined}>Print record</Button>
         {preparing && <Typography variant='body2' role='status' sx={{alignSelf:'center'}}>Preparing record…</Typography>}
      </Stack>
      {error && <Alert severity='error'>{error}</Alert>}
      {loadError && <LoadError message={loadError} onRetry={()=>setRefresh(n=>n+1)} />}
      {verification && <Alert severity={verification==='Verified'?'success':'error'}>{verification}</Alert>}
      {loading && (data ? <LinearProgress aria-label='Refreshing audit record' /> : <SectionSkeleton label='Loading audit record' />)}
      {!loadError && data && <>
         <Typography>Opening {formatMoney(data.opening_balance)} · Closing {formatMoney(data.closing_balance)} · Current {formatMoney(data.current.running_balance)} (billed {formatMoney(data.current.billed_balance)}, unbilled {formatMoney(data.current.unbilled_balance)}) · Retainer available {formatMoney(data.current.retainer_available)}</Typography>
         {data.current.held_credit_available!=null && <Typography>Held receipt credit {formatMoney(data.current.held_credit_available)} · Proposed next statement after credit {formatMoney(data.current.proposed_statement_balance)}</Typography>}
         <Typography variant='caption'>{data.methodology}</Typography>
         {data.entries.length===0 ? <EmptyState title='No history in this date range.' /> : <>
         <Paper variant='outlined' sx={{overflowX:'auto'}}><Table size='small' aria-label='Account history'><TableHead><TableRow>
            {['When / who','Business activity and changes','Debit','Credit','Balance','Retainer'].map((t,i)=><TableCell key={t} align={i>=2?'right':'left'}>{t}</TableCell>)}
         </TableRow></TableHead><TableBody>
            {data.entries.map(entry=><TableRow key={entry.id} sx={{verticalAlign:'top'}}>
               <TableCell>{auditTime(entry.occurred_at)}{entry.reconstructed && <Typography variant='caption' display='block'>Reconstructed from existing records, before audit logging began</Typography>}
                  {entry.presentation.actors.map(name=><Typography key={name} variant='body2'>{name}</Typography>)}
               </TableCell>
               <TableCell sx={{maxWidth:650,overflowWrap:'anywhere'}}>
                  <Typography variant='body2'>{entry.presentation.description}</Typography>
                  <details><summary>Changes ({entry.presentation.changes.length})</summary>
                     {(entry.presentation.client_changes || entry.presentation.changes).map(change=><Box key={change.event_id} sx={{my:1}}>
                        <Typography variant='body2'>{change.kind==='statement_archive'?change.text:`${change.operation}: ${change.label}`} · {change.actor}</Typography>
                        {change.fields?.map(field=><Typography key={field.field} variant='body2'>{field.text.replace(' -> ',' → ')}</Typography>)}
                        {change.summaries?.map((summary,i)=><Typography key={i} variant='body2'>{summary}</Typography>)}
                        {change.reason && <Typography variant='body2'>Reason: {change.reason}</Typography>}
                     </Box>)}
                  </details>
               </TableCell>
               <TableCell align='right' sx={{whiteSpace:'nowrap'}}>{entry.presentation.debit}</TableCell>
               <TableCell align='right' sx={{whiteSpace:'nowrap'}}>{entry.presentation.credit}</TableCell>
               <TableCell align='right' sx={{whiteSpace:'nowrap'}}>{entry.presentation.balance}</TableCell>
               <TableCell align='right' sx={{whiteSpace:'nowrap'}}>{entry.presentation.retainer}</TableCell>
            </TableRow>)}
         </TableBody></Table></Paper>
         </>}
         {/* Shown with an empty range too, so the page position stays visible. */}
         <Stack direction='row' spacing={1} alignItems='center'><Button variant='outlined' disabled={!shownOffset || loading} onClick={()=>setFilter({...filter,offset:shownOffset-25})}>Previous history</Button><Typography>{data.total?shownOffset+1:0}–{Math.min(shownOffset+25,data.total)} of {data.total}</Typography><Button variant='outlined' disabled={shownOffset+25>=data.total || loading} onClick={()=>setFilter({...filter,offset:shownOffset+25})}>Next history</Button></Stack>
      </>}
      <Typography variant='h6'>Printed records</Typography>
      <Typography variant='body2'>To confirm a document is authentic and unchanged, give the firm its record ID; the firm's system recomputes the SHA-256 digest and checks it against the stored original and the audit chain. The firm can reopen the exact stored document using this ID.</Typography>
      {!loadError && data && (printed.records.length===0 ? <EmptyState title='No printed records.' /> : <>
      <Paper variant='outlined' sx={{overflowX:'auto'}}><Table size='small' aria-label='Printed audit records'><TableHead><TableRow><TableCell>Record type / generated by / when</TableCell><TableCell>Range / record / SHA-256</TableCell><TableCell>Actions</TableCell></TableRow></TableHead><TableBody>
         {printed.records.map(r=><TableRow key={r.record_id}><TableCell>{recordLabel(r.record_type)}<br />{r.generated_by_name}<br />{auditTime(r.generated_at)}</TableCell><TableCell sx={{overflowWrap:'anywhere',maxWidth:600}}>{r.start_date ? formatDate(r.start_date,{field:'start_date'}) : 'Beginning'} – {r.end_date ? formatDate(r.end_date,{field:'end_date'}) : 'Generation time'}<br />{r.record_id}<br />SHA-256: {r.document_sha256}</TableCell><TableCell>
            <Stack direction='row' useFlexGap flexWrap='wrap' gap={1}>
               <Button variant='outlined' disabled={busy} onClick={()=>action(()=>openAuditRecord(ids,r.record_id))}>Reopen exact PDF</Button>
               <Button variant='outlined' disabled={busy} onClick={()=>action(async()=>{const v=await verifyAuditRecord(ids,r.record_id);setVerification(v.valid?'Verified':'Verification failed');})}>Verify</Button>
            </Stack>
         </TableCell></TableRow>)}
      </TableBody></Table></Paper>
      <Stack direction='row' spacing={1}><Button variant='outlined' disabled={!recordOffset || loading} onClick={()=>setRecordOffset(n=>n-25)}>Previous records</Button><Button variant='outlined' disabled={recordOffset+25>=printed.total || loading} onClick={()=>setRecordOffset(n=>n+25)}>Next records</Button></Stack>
      </>)}
   </Stack></Box>;
}
