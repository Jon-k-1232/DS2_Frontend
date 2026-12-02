import ActorName from '../../../Components/Workspace/ActorName';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Alert, Button, Checkbox, Chip, FormControlLabel, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';
import { context } from '../../../App';
import { invoiceExceptionCall } from '../../../Services/ApiCalls/InvoiceExceptionCalls';
import { fetchFileDownload } from '../../../Services/ApiCalls/FetchCalls';
import FormActions from '../../../Components/Design/FormActions';
export default function InvoiceHistory({ invoiceID, onBalanceChange, revision, statusSlot }) {
   const { accountID, userID, accessLevel } = useContext(context).loggedInUser;
   const admin=['admin','super admin'].includes((accessLevel || '').toLowerCase());
   const [history, setHistory] = useState(null);
   const [reason, setReason] = useState('');
   const [condition, setCondition] = useState('bounced_check');
   const [selected, setSelected] = useState([]);
   const [busy, setBusy] = useState(false);
   const [error, setError] = useState('');
   const [open, setOpen] = useState(false);
   const latestRequest = useRef(0);
   const load = useCallback(async () => {
      const request = ++latestRequest.current;
      const result = await invoiceExceptionCall({ accountID, userID, invoiceID });
      if (request !== latestRequest.current) return;
      if (result.status !== 200) { setError(result.message); return; }
      setError('');
      setHistory(result);
      if (onBalanceChange) onBalanceChange(result.current_remaining_balance);
   }, [accountID, userID, invoiceID, onBalanceChange]);
   useEffect(() => {
      if (invoiceID) load();
      return () => { latestRequest.current += 1; };
   }, [invoiceID, load, revision]);
   const active = history?.exceptions?.find(e => ['flagged', 'reversed'].includes(e.state));
   const act = async (operation, body) => {
      setBusy(true); setError('');
      try {
         const result = await invoiceExceptionCall({ accountID, userID, invoiceID, exceptionID: active?.exception_id, operation, body });
         if (result.status !== 200) { setError(result.message); return; }
         setOpen(false); setSelected([]); setReason('');
         await load();
      } finally { setBusy(false); }
   };
   const download = async r => {
      setBusy(true); setError('');
      try {
         const result = await fetchFileDownload(r.artifact_key, `invoice_revision_${r.revision}.zip`, accountID, userID);
         if (result?.status !== 200) setError(result?.message || 'Download failed.');
      } catch (e) { setError('Download failed. Please try again.'); }
      finally { setBusy(false); }
   };
   if (!invoiceID) return null;
   // Shown in `statusSlot` when the page provides one, otherwise beside the section heading.
   const lockChip = history?.sent_locked ? <Chip size='small' color='info' label='Sent · locked' /> : null;
   return <Paper variant='outlined' component='section' aria-label='Invoice history' sx={{ p: 2.5, borderRadius: 2, mb: 2 }}>
      <Stack direction='row' useFlexGap flexWrap='wrap' alignItems='center' gap={1} sx={{ mb: 1.5 }}>
         <Typography component='h2' variant='h6'>Invoice history</Typography>
         {statusSlot ? createPortal(lockChip, statusSlot) : lockChip}
      </Stack>
      {error && <Alert severity='error'>{error}</Alert>}
      {history?.sent_locked && <Alert severity='info'>Sent — locked · {history.locked_invoice_number}. Original records and PDFs are preserved.</Alert>}
      {!admin && <Alert severity='info'>Only admins may flag, reverse or resolve a bounced-check exception.</Alert>}
      {admin && history?.sent_locked && !active && <Button variant='outlined' sx={{ mt: 1 }} disabled={busy} onClick={() => setOpen(!open)}>Flag exception</Button>}
      {admin && open && <Stack spacing={1} sx={{ my: 2 }}>
         <TextField variant='outlined' size='small' select label='Condition' value={condition} onChange={e => setCondition(e.target.value)}>
            {history.conditions.map(c => <MenuItem key={c.code} value={c.code}>{c.label}</MenuItem>)}
         </TextField>
         <TextField variant='outlined' size='small' label='Reason' multiline value={reason} inputProps={{ maxLength: 2000 }} onChange={e => setReason(e.target.value)} />
         <Typography>Select the affected payments:</Typography>
         {history.statementPayments.filter(p => p.eligible_for_exception).map(p => <FormControlLabel key={p.payment_id}
            control={<Checkbox checked={selected.includes(p.payment_id)} onChange={e => setSelected(e.target.checked ? [...selected, p.payment_id] : selected.filter(id => id !== p.payment_id))} />}
            label={`Payment #${p.payment_id}: $${Math.abs(Number(p.payment_amount)).toFixed(2)} ${p.payment_reference_number || ''}`} />)}
         {!history.statementPayments.some(p => p.eligible_for_exception) && <Typography>No eligible receipts on this statement.</Typography>}
         <FormActions primaryLabel='Record exception' primaryType='button' onPrimary={() => act('flag', { condition, reason, paymentIds: selected })} primaryDisabled={busy || !reason.trim() || !selected.length} />
      </Stack>}
      {active && <Stack spacing={1} sx={{ my: 2 }}>
         <Alert severity='warning'>Exception #{active.exception_id}: {active.state}. {active.reason}</Alert>
         <Typography>{active.payments.map(p => `Payment #${p.payment_id} ($${Number(p.amount).toFixed(2)})`).join(', ')}</Typography>
         {admin && (active.state === 'flagged' ? <Stack direction='row' spacing={2}>
            <Button variant='outlined' color='error' disabled={busy} onClick={() => act('reverse')}>Reverse selected payments</Button>
            <Button variant='outlined' disabled={busy} onClick={() => act('resolve', { action: 'cancel' })}>Cancel flag</Button>
         </Stack> : <Stack direction='row' spacing={2}>
            <Button variant='outlined' disabled={busy} onClick={() => act('resolve', { action: 'revision' })}>Issue revision for reprint / resend</Button>
            <Button variant='outlined' disabled={busy} onClick={() => act('resolve', { action: 'roll_forward' })}>Roll into next invoice</Button>
         </Stack>)}
      </Stack>}
      {!!history?.revisions?.length && <Typography component='h3' variant='subtitle1' sx={{ mt: 1.5 }}>Archived versions</Typography>}
      {history?.revisions?.some(r => r.revision > 0) && <Typography variant='body2'>Each revision includes its correction and the unchanged original invoice. Reprint or resend both together.</Typography>}
      {history?.revisions?.map(r => <Button key={r.revision} size='small' variant='outlined' sx={{ mr: 1, mt: 1 }} disabled={busy || !r.artifact_key} onClick={() => download(r)}>
         {r.revision === 0 ? 'Reprint original' : `Reprint revision ${r.revision}`} (${Number(r.issued_amount).toFixed(2)})
      </Button>)}
      {!!history?.events?.length && <Typography component='h3' variant='subtitle1' sx={{ mt: 1.5 }}>History</Typography>}
      {history?.events?.map(e => <Typography key={e.history_id} variant='body2' sx={{ my: 1 }}>
         {new Date(e.created_at).toLocaleString()} · <ActorName id={e.actor_id} name={e.actor_name}/> · {e.event.replaceAll('_', ' ')}
         {e.detail.reason ? ` · ${e.detail.reason}` : ''}
         {e.detail.payment_ids ? ` · Payments ${e.detail.payment_ids.join(', ')}` : ''}
         {e.detail.reversal_ids?.length ? ` · Reversals ${e.detail.reversal_ids.join(', ')}` : ''}
         {e.detail.retainer_cancellations?.length ? ` · Cancelled credits: ${e.detail.retainer_cancellations.map(c => `retainer #${c.retainer_id} $${Number(c.amount).toFixed(2)}`).join(', ')}` : ''}
         {e.detail.after_balance != null ? ` · Balance $${Number(e.detail.after_balance).toFixed(2)}` : ''}
      </Typography>)}
   </Paper>;
}
