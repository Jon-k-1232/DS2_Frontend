import React, { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { SummaryCard } from '../../../../Components/Design/SummaryCard';
import { formatMoney } from '../../../../Components/Design/gridFormatters';
import { approveStatementDraft, discardStatementDraft, openStatementDraftPdf, sendStatementDrafts } from '../../../../Services/ApiCalls/StatementDraftCalls';
import ChecksConfirmDialog from './ChecksConfirmDialog';
import { checksCount, clientName, longDate } from '../billingPeriod';
import { clearPendingSend, isPendingSendEvent, isPendingSendStillSaved, readPendingSends, savePendingSend } from '../pendingSend';

const STATUS = { prepared: 'Prepared', approved: 'Approved', sent: 'Sent', discarded: 'Discarded' };
export const isOpenDraft = d => ['prepared', 'approved'].includes(d.status);

// "Waiting for approval" only describes a prepared draft; for an approved draft
// (or one no longer in the latest list) the code is dropped from its checks.
export const checksForStatus = (checks, status) => {
   if (!checks || status === 'prepared') return checks;
   const codes = (checks.codes || []).filter(code => code !== 'open_draft');
   const removed = (checks.codes || []).length - codes.length;
   return { ...checks, codes, count: Math.max(0, (Number(checks.count) || 0) - removed) };
};

// A refusal lists what changed since the draft was prepared (per line or per category).
export const changedText = item => {
   if (typeof item === 'string') return item;
   const what = item.category || (item.transactionId || item.transaction_id ? `Line ${item.transactionId || item.transaction_id}` : item.occurrenceId ? `Recurring charge ${item.occurrenceId}` : 'Item');
   const how = item.change || item.reason || item.message;
   return how ? `${what}: ${how}` : what;
};

// A request without a server answer (network failure, 5xx) is ambiguous: it
// may have committed. A send retry must reuse the same Idempotency-Key so
// nothing is issued twice; approve/discard/prepare must re-check first.
const isAmbiguous = e => !e?.status || e.status >= 500;
export const isDefinitiveRefusal = e => !isAmbiguous(e);

// refreshDrafts(): reloads this business's open drafts; resolves true when the
// server list was applied. resolveSendChecks(drafts): Map(draftId ->
// checks | null) read fresh for each draft's own business and work-through
// date; a draft missing from the map has unknown checks and blocks the send.
// billingDisabled (inactive business): drafts can be reviewed and discarded,
// not approved or sent; an unconfirmed send can still be replayed.
// The page keys this panel by account, user and business.
export default function DraftsPanel({ accountID, userID, entityId, isAdmin, drafts, setDrafts, clientFor, onSent, onBusyChange, disabled, billingDisabled, refreshDrafts, resolveSendChecks, loadError }) {
   // [{ draftIds, customerIds, key, message }] — sends without a final result for
   // every draft, read back from storage so they survive a reload. Normally at
   // most one; two tabs sending at the same moment can leave more.
   const [pendingSends, setPendingSends] = useState(() => readPendingSends(accountID, userID, entityId));
   // Why each pending send is unconfirmed, by Idempotency-Key (kept here, never
   // written back to the saved request).
   const [sendMessages, setSendMessages] = useState({});
   const [selected, setSelected] = useState([]);
   const [results, setResults] = useState(null);
   const [error, setError] = useState('');
   const [busy, setBusy] = useState(false);
   const [discarding, setDiscarding] = useState(null);
   const [reason, setReason] = useState('');
   // { draftIds, flagged } — the exact selection and checks the user confirms.
   const [confirmSend, setConfirmSend] = useState(null);
   // The latest drafts list, readable after an await (a closure would be stale).
   const latestDrafts = useRef(drafts);
   latestDrafts.current = drafts;

   // Another tab can add or finish a pending send for this business: follow it.
   useEffect(() => {
      const onStorage = event => {
         if (isPendingSendEvent(event, accountID, userID, entityId)) setPendingSends(readPendingSends(accountID, userID, entityId));
      };
      window.addEventListener('storage', onStorage);
      return () => window.removeEventListener('storage', onStorage);
   }, [accountID, userID, entityId]);

   // The page locks the business picker while an action here is pending.
   useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);
   useEffect(() => () => onBusyChange?.(false), [onBusyChange]);

   const open = drafts.filter(isOpenDraft);
   // A confirmation belongs to the exact drafts it was opened for: once any of
   // them leaves the open list it is dropped, so it cannot come back later
   // (even after the panel hid itself) offering to send a closed draft.
   useEffect(() => {
      if (confirmSend && confirmSend.draftIds.some(id => !drafts.some(d => d.draftId === id && isOpenDraft(d)))) setConfirmSend(null);
   }, [drafts, confirmSend]);
   // Stays visible while there is something to read or retry (e.g. an
   // unconfirmed send whose drafts have already left the open list).
   if (!open.length && !results && !error && !loadError && !pendingSends.length) return null;
   const name = customerId => clientName(clientFor(customerId) || { customerId });
   const update = summary => setDrafts(prev => ({ ...prev, [summary.draftId]: { ...prev[summary.draftId], ...summary } }));
   const selectedOpen = selected.filter(id => open.some(d => d.draftId === id));
   const refresh = () => Promise.resolve(refreshDrafts?.()).catch(() => false);
   // Each draft's status comes from the latest drafts list, so a draft approved
   // since the checks were read no longer shows "waiting for approval".
   const flaggedFor = (checked, list = drafts) => checked
      .map(item => ({ ...item, checks: checksForStatus(item.checks, list.find(d => d.draftId === item.draftId)?.status) }))
      .filter(item => checksCount({ checks: item.checks }) > 0)
      .map(item => ({ ...(clientFor(item.customerId) || { customer_id: item.customerId }), customer_id: item.customerId, checks: item.checks }));

   // Every selected draft must still be open in the latest list, or nothing is sent.
   const assertStillOpen = ids => {
      const current = latestDrafts.current.filter(isOpenDraft);
      if (ids.some(id => !current.some(d => d.draftId === id))) {
         throw new Error('A selected draft is no longer open, so nothing was sent. Review the selection and try again.');
      }
   };
   const run = async fn => {
      setBusy(true);
      setError('');
      try { await fn(); } catch (e) { setError(e.message); } finally { setBusy(false); }
   };
   // Approve and discard: on any failure re-read the drafts (the draft may have
   // closed elsewhere, or the change may have committed without an answer).
   const transition = async (verb, call) => {
      try {
         return await call();
      } catch (e) {
         const authoritative = await refresh();
         if (!isAmbiguous(e)) throw e;
         throw Object.assign(new Error(`The server did not confirm the ${verb} (${e.message}). It may have been saved. ${authoritative
            ? 'The drafts list was refreshed; check the draft\'s status before trying again.'
            : 'Use Refresh billing and check the draft\'s status before trying again.'}`), { uncertain: true });
      }
   };
   const approve = draft => run(async () => {
      update(await transition('approval', () => approveStatementDraft(accountID, userID, draft.draftId)));
      await refresh();
   });
   // A definitive refusal keeps the dialog (and the typed reason) open with the
   // message; success or an unconfirmed outcome closes it.
   const closeDiscard = () => { setDiscarding(null); setReason(''); };
   const discard = () => run(async () => {
      const target = discarding;
      let summary;
      try {
         summary = await transition('discard', () => discardStatementDraft(accountID, userID, target.draftId, reason.trim()));
      } catch (e) {
         if (e.uncertain) closeDiscard();
         throw e;
      }
      update(summary);
      setSelected(prev => prev.filter(id => id !== target.draftId));
      closeDiscard();
      await refresh();
   });
   // Saves a new request before it leaves, so a reload while it is in flight
   // cannot lose it. A new send waits while an earlier one (e.g. from another
   // tab) is unresolved.
   const reserve = request => {
      const earlier = readPendingSends(accountID, userID, entityId);
      if (earlier.length) {
         setPendingSends(earlier);
         throw new Error('An earlier send for this business has not been confirmed, so nothing was sent. Use Retry send first.');
      }
      if (!savePendingSend(accountID, userID, entityId, request)) {
         throw new Error('This browser could not save the send for a safe retry, so nothing was sent. Allow site storage and try again.');
      }
   };
   const forget = request => {
      clearPendingSend(accountID, userID, entityId, request.key);
      setPendingSends(readPendingSends(accountID, userID, entityId));
   };
   // Records why a request is still unconfirmed. Touches only that request's
   // entry: a late error never replaces a newer send, and never brings back one
   // that has since been answered.
   const keep = (request, message) => {
      const stillPending = isPendingSendStillSaved(accountID, userID, entityId, request.key);
      setSendMessages(prev => ({ ...prev, [request.key]: message }));
      setPendingSends(readPendingSends(accountID, userID, entityId));
      if (!stillPending) {
         setError(`A send did not get an answer here (${message}), and it is no longer saved for retry in this browser; another tab may have received the answer. Check the drafts list before sending again.`);
      }
   };
   // One send request is its exact draft ids plus one Idempotency-Key. A replay
   // stays pending until the server returns a result for every draft, whatever
   // else it answers: an error then says nothing about the first attempt.
   const post = async (request, { replay = false } = {}) => {
      if (!replay) reserve(request);
      let outcome;
      try {
         outcome = await sendStatementDrafts(accountID, userID, request.draftIds, request.key);
      } catch (e) {
         const unconfirmed = replay || isAmbiguous(e);
         if (unconfirmed) {
            keep(request, e.message);
            // Not awaited: Retry send must be available at once, whatever the
            // refresh does (the exact request is already saved).
            refresh();
            return;
         }
         forget(request);
         await refresh();
         throw e;
      }
      // Definitive per-draft outcomes: the key is finished with, so a later send
      // (e.g. after an integrity flag is resolved) is evaluated again.
      forget(request);
      setResults(outcome);
      outcome.filter(r => r.status === 'sent').forEach(update);
      setSelected(prev => prev.filter(id => !outcome.some(r => r.draftId === id && r.status === 'sent')));
      if (outcome.some(r => r.status === 'sent')) await onSent?.();
      else await refresh();
   };
   const send = ids => {
      setConfirmSend(null);
      const draftIds = [...ids].sort((a, b) => a - b);
      const customerIds = draftIds.map(id => drafts.find(d => d.draftId === id)?.customerId).filter(Boolean);
      return post({ draftIds, customerIds, key: crypto.randomUUID(), savedAt: Date.now() });
   };
   // No checks lookup here: the request may already have been committed.
   const retrySend = request => run(() => post(request, { replay: true }));
   // Checks are resolved fresh for every selected draft (its own business and
   // work-through date), never from whatever cutoff happens to be on screen.
   // Unknown checks block the send rather than skipping the confirmation.
   const startSend = () => run(async () => {
      if (!selectedOpen.length) throw new Error('Select at least one draft to send.');
      const chosen = selectedOpen.map(id => open.find(d => d.draftId === id));
      let resolved;
      try {
         resolved = await resolveSendChecks(chosen);
      } catch (e) {
         resolved = new Map();
      }
      const unknown = chosen.filter(d => !resolved.has(d.draftId));
      if (unknown.length) {
         throw new Error(`Checks for ${unknown.map(d => name(d.customerId)).join(', ')} could not be confirmed, so nothing was sent. Use Refresh billing and try again.`);
      }
      const checked = chosen.map(d => ({ draftId: d.draftId, customerId: d.customerId, checks: resolved.get(d.draftId) }));
      const draftIds = chosen.map(d => d.draftId);
      // Decided against the drafts as they are now, not when Send was clicked.
      assertStillOpen(draftIds);
      if (flaggedFor(checked, latestDrafts.current).length) setConfirmSend({ draftIds, checked });
      else await send(draftIds);
   });
   const confirmSendNow = () => run(async () => {
      try {
         assertStillOpen(confirmSend.draftIds);
      } catch (e) {
         setConfirmSend(null);
         throw e;
      }
      await send(confirmSend.draftIds);
   });
   const pdf = draft => run(() => openStatementDraftPdf(accountID, userID, draft.draftId));

   return (
      <SummaryCard label='Statements waiting for approval' sx={{ mb: 0 }} header={(
         <Box>
            <Typography id='drafts-heading' component='h2' variant='subtitle1'>Statements waiting for approval</Typography>
            <Typography variant='body2' color='text.secondary'>
               A draft freezes the lines and totals for approval. Work entered later stays for the next statement. Sending finalizes the frozen statement; if anything in it changed, the server refuses and you prepare it again.
            </Typography>
         </Box>
      )}>
         {loadError && <Alert severity='warning'>{`Open drafts could not be loaded (${loadError}). Any drafts listed here may be out of date. Use Refresh billing.`}</Alert>}
         {error && <Alert severity='error' onClose={() => setError('')}>{error}</Alert>}
         {pendingSends.map(request => (
            <Alert key={request.key} severity='warning'>
               <Typography variant='body2' sx={{ mb: 1 }}>
                  {`The server did not confirm the send for ${request.customerIds.map(name).join(', ')} (${sendMessages[request.key] || request.message || 'no answer arrived before the page closed'}). It may have been sent. Retry send repeats exactly this request, so nothing is issued twice. Other drafts can be sent once the server answers for every draft in it.`}
               </Typography>
               <Button size='small' variant='outlined' disabled={busy} onClick={() => retrySend(request)}>{`Retry send (${request.draftIds.length})`}</Button>
            </Alert>
         ))}
         {open.length > 0 && (
            <Box sx={{ overflowX: 'auto' }}><Table size='small' aria-label='Open statement drafts'>
               <TableHead>
                  <TableRow>
                     <TableCell padding='checkbox' />
                     <TableCell>Client</TableCell>
                     <TableCell>Work through</TableCell>
                     <TableCell align='right'>Total</TableCell>
                     <TableCell>Status</TableCell>
                     <TableCell>Actions</TableCell>
                  </TableRow>
               </TableHead>
               <TableBody>
                  {open.map(draft => (
                     <TableRow key={draft.draftId}>
                        <TableCell padding='checkbox'>
                           <Checkbox
                              inputProps={{ 'aria-label': `Select draft for ${name(draft.customerId)}` }}
                              checked={selected.includes(draft.draftId)}
                              disabled={busy || disabled || billingDisabled}
                              onChange={e => setSelected(prev => (e.target.checked ? [...prev, draft.draftId] : prev.filter(id => id !== draft.draftId)))}
                           />
                        </TableCell>
                        <TableCell>{name(draft.customerId)}</TableCell>
                        <TableCell>{draft.workThroughDate ? longDate(draft.workThroughDate) : '—'}</TableCell>
                        <TableCell align='right'>{formatMoney(draft.total)}</TableCell>
                        <TableCell><Chip size='small' color={draft.status === 'approved' ? 'success' : 'default'} label={STATUS[draft.status] || draft.status} /></TableCell>
                        <TableCell>
                           <Stack direction='row' spacing={1}>
                              <Button size='small' variant='outlined' disabled={busy} onClick={() => pdf(draft)} aria-label={`Draft PDF for ${name(draft.customerId)}`}>Draft PDF</Button>
                              {isAdmin && draft.status !== 'approved' && (
                                 <Button size='small' variant='outlined' disabled={busy || disabled || billingDisabled} onClick={() => approve(draft)} aria-label={`Approve draft for ${name(draft.customerId)}`}>Approve</Button>
                              )}
                              <Button size='small' variant='outlined' color='error' disabled={busy || disabled} onClick={() => { setError(''); setDiscarding(draft); setReason(''); }} aria-label={`Discard draft for ${name(draft.customerId)}`}>Discard</Button>
                           </Stack>
                        </TableCell>
                     </TableRow>
                  ))}
               </TableBody>
            </Table></Box>
         )}
         {open.length > 0 && (
            <Box display='flex' justifyContent='flex-end'>
               <Button variant='contained' disabled={busy || disabled || billingDisabled || pendingSends.length > 0 || !selectedOpen.length} onClick={startSend}>
                  {`Send selected drafts (${selectedOpen.length})`}
               </Button>
            </Box>
         )}
         {results && (
            <Alert severity={results.every(r => r.status === 'sent') ? 'success' : 'warning'} onClose={() => setResults(null)}>
               <Typography variant='body2'>Send results</Typography>
               <Box component='ul' sx={{ m: 0, pl: 2.5 }} aria-label='Send results'>
                  {results.map(r => (
                     <li key={r.draftId}>
                        {r.status === 'sent'
                           ? `${name(r.customerId)}: sent${r.invoiceId ? ` (statement #${r.invoiceId})` : ''}`
                           : `${name(r.customerId)}: not sent – ${r.message || 'refused by the server'}`}
                        {Array.isArray(r.changed) && r.changed.length > 0 && (
                           <Box component='ul' sx={{ m: 0, pl: 2.5 }} aria-label={`What changed for ${name(r.customerId)}`}>
                              {r.changed.map((item, i) => <li key={i}>{changedText(item)}</li>)}
                           </Box>
                        )}
                     </li>
                  ))}
               </Box>
               {results.some(r => r.status !== 'sent') && <Typography variant='body2' sx={{ mt: 0.5 }}>Discard a refused draft and prepare it again to pick up the changes.</Typography>}
            </Alert>
         )}

         <ChecksConfirmDialog open={Boolean(confirmSend)} flagged={confirmSend ? flaggedFor(confirmSend.checked) : []} verb='send' busy={busy} onConfirm={confirmSendNow} onCancel={() => setConfirmSend(null)} />

         <Dialog open={Boolean(discarding)} onClose={() => !busy && setDiscarding(null)} aria-labelledby='discard-draft-title'>
            <DialogTitle id='discard-draft-title'>Discard draft</DialogTitle>
            <DialogContent>
               <DialogContentText>
                  {discarding ? `Discarding releases the lock for ${name(discarding.customerId)}. Nothing is billed.` : ''}
               </DialogContentText>
               {error && <Alert severity='error' sx={{ mt: 1 }}>{error}</Alert>}
               <TextField
                  autoFocus
                  fullWidth
                  required
                  variant='outlined'
                  size='small'
                  margin='dense'
                  label='Reason for discarding'
                  value={reason}
                  onChange={e => setReason(e.target.value)}
                  helperText='Required (at least 3 characters). Kept in the audit history.'
                  inputProps={{ maxLength: 500 }}
               />
            </DialogContent>
            <DialogActions>
               <Button variant='text' onClick={() => setDiscarding(null)} disabled={busy}>Cancel</Button>
               <Button variant='contained' color='error' onClick={discard} disabled={busy || reason.trim().length < 3}>Discard draft</Button>
            </DialogActions>
         </Dialog>
      </SummaryCard>
   );
}
