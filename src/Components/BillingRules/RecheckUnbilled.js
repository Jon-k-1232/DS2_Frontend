import { useContext, useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Link, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TablePagination, TableRow, TextField, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { context } from '../../App';
import { recheckUnbilled } from '../../Services/ApiCalls/BillingRulesCalls';
import { formatCurrency } from '../../Pages/AccountAudit/auditFormatters';
import { formatDate } from '../Design/gridFormatters';
import { reasonValid, REASON_MAX, SETTINGS_REASON_MIN } from './ruleHelpers';

// Lines on another business's job are listed only (the server never changes them).
const manual = row => row.wrongBusiness ?? row.reasons.includes('Job belongs to another business');
const totalAmount = rows => rows.reduce((sum, row) => sum + Number(row.amount), 0);
const PAGE_SIZE = 25;

function rowStatus(row, finished) {
   if (row.error) return row.error;
   if (manual(row)) return 'Manual fix only';
   if (!finished) return 'Mark not billable';
   return row.applied ? 'Applied' : 'Unchanged';
}

export default function RecheckUnbilled({ entityId, name, disabled }) {
   const { accountID, userID } = useContext(context).loggedInUser;
   const [open, setOpen] = useState(false);
   const [busy, setBusy] = useState(false);
   const [rows, setRows] = useState(null);
   const [finished, setFinished] = useState(false);
   const [page, setPage] = useState(0);
   const [reason, setReason] = useState('');
   const [error, setError] = useState('');
   const eligibleRows = rows?.filter(row => !manual(row)) || [];
   const eligible = eligibleRows.length;
   const valid = reasonValid(reason, SETTINGS_REASON_MIN);

   const run = async dryRun => {
      if (disabled || busy || (!dryRun && (!valid || !eligible || finished))) return;
      setBusy(true);
      setError('');
      if (dryRun) {
         setOpen(true);
         setRows(null);
         setFinished(false);
         setReason('');
      }
      try {
         const next = await recheckUnbilled(accountID, userID, { entityId, dryRun, reason: dryRun ? 'Preview' : reason.trim() });
         setRows(next);
         setPage(0);
         setFinished(!dryRun);
      } catch (e) {
         setError(e.message);
         // Apply checks the live ledger. Get a new preview after an interrupted write.
         setRows(null);
      } finally {
         setBusy(false);
      }
   };

   return <>
      <Button variant='outlined' disabled={disabled || busy} onClick={() => run(true)}>Re-check unbilled work</Button>
      <Dialog open={open} onClose={busy ? undefined : () => setOpen(false)} maxWidth='md' fullWidth aria-labelledby='recheck-title'>
         <DialogTitle id='recheck-title'>{finished ? 'Re-check results' : 'Re-check unbilled work'} for {name}</DialogTitle>
         <DialogContent><Stack spacing={2}>
            <Typography>Only unbilled lines can change. Jobs belonging to another business are listed for manual fixing.</Typography>
            {busy && <Typography role='status'>{rows ? 'Applying billing rules…' : 'Checking unbilled work…'}</Typography>}
            {error && <Alert severity='error'>{error}</Alert>}
            {rows && <>
               <Typography>{rows.length} {rows.length === 1 ? 'line' : 'lines'} · {formatCurrency(totalAmount(rows))} total</Typography>
               {!finished && eligible > 0 && eligible < rows.length && <Typography>
                  {formatCurrency(totalAmount(eligibleRows))} can be marked not billable.
               </Typography>}
               {rows.length === 0 ? <Typography>No unbilled lines need changes.</Typography> : <>
                  <TableContainer><Table size='small' aria-label='Re-check lines'>
                     <TableHead><TableRow>{['Transaction', 'Date', 'Client ID', 'Amount', 'Reasons', 'Result'].map(label => <TableCell key={label}>{label}</TableCell>)}</TableRow></TableHead>
                     <TableBody>{rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(row => <TableRow key={row.transactionId}>
                        <TableCell><Link component={RouterLink} to={`/work/entries/${row.customerId}/${row.transactionId}/edit`}>#{row.transactionId}</Link></TableCell>
                        <TableCell>{formatDate(row.date, { field: 'date' })}</TableCell><TableCell>{row.customerId}</TableCell><TableCell>{formatCurrency(row.amount)}</TableCell>
                        <TableCell>{row.reasons.join(' · ')}</TableCell>
                        <TableCell>{rowStatus(row, finished)}</TableCell>
                     </TableRow>)}</TableBody>
                  </Table></TableContainer>
                  {rows.length > PAGE_SIZE && <TablePagination component='div' count={rows.length} rowsPerPage={PAGE_SIZE} rowsPerPageOptions={[PAGE_SIZE]} page={page} onPageChange={(_event, next) => setPage(next)} />}
               </>}
               {!finished && eligible > 0 && <>
                  <Typography>Applying checks the current rules and unbilled lines again. The eligible lines may have changed since this preview.</Typography>
                  <TextField required multiline size='small' label='Reason for change' value={reason} onChange={e => setReason(e.target.value)}
                     inputProps={{ maxLength: REASON_MAX }} helperText='Enter 3–500 characters.' disabled={busy} />
               </>}
            </>}
         </Stack></DialogContent>
         <DialogActions>
            {/* The secondary action sits at the far left; Close then the primary on the right. */}
            {error && <Button variant='outlined' sx={{ mr: 'auto' }} disabled={busy || disabled} onClick={() => run(true)}>Preview again</Button>}
            <Button variant='text' disabled={busy} onClick={() => setOpen(false)}>Close</Button>
            {!finished && eligible > 0 && <Button variant='contained' disabled={busy || disabled || !valid} onClick={() => run(false)}>Mark these {eligible} not billable</Button>}
         </DialogActions>
      </Dialog>
   </>;
}
