import { EmptyState, LoadError, SectionSkeleton } from '../../../../Components/Design/AsyncState';
import { useCallback, useContext, useEffect, useState } from 'react';
import { Alert, Button, LinearProgress, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { context } from '../../../../App';
import { fetchPreInvoiceReview } from '../../../../Services/ApiCalls/BillingReviewCalls';
import { formatDate, formatMoney, formatQuantity } from '../../../../Components/Design/gridFormatters';

export default function PreInvoiceTab() {
   const { accountID, userID, token } = useContext(context).loggedInUser;
   const [customerId, setCustomerId] = useState('');
   const [start, setStart] = useState('');
   const [end, setEnd] = useState('');
   const [data, setData] = useState(null);
   const [loading, setLoading] = useState(false);
   const [error, setError] = useState('');

   const run = useCallback(async () => {
      if (!customerId || !start || !end) return;
      setLoading(true);
      setError('');
      const res = await fetchPreInvoiceReview(accountID, userID, token, { customerId, start, end });
      if (res?.error) {
         setError(res.error);
         setData(null);
      } else setData({ transactions: res?.transactions || [], totalSum: Number(res?.totalSum || 0), anomaly: res?.anomaly || null });
      setLoading(false);
   }, [accountID, userID, token, customerId, start, end]);

   useEffect(() => {
      // Don't auto-run on mount; user must pick a customer.
   }, []);

   const a = data?.anomaly;

   return (
      <Stack spacing={2}>
         <Typography variant='body2' color='text.secondary'>
            Spot-check the next invoice before it goes out. Client's spike/drop vs. the trailing 6-period average is flagged automatically.
         </Typography>
         <Stack direction='row' spacing={2}>
            <TextField label='Client ID' size='small' value={customerId} onChange={e => setCustomerId(e.target.value)} />
            <TextField label='Period start' size='small' value={start} onChange={e => setStart(e.target.value)} />
            <TextField label='Period end' size='small' value={end} onChange={e => setEnd(e.target.value)} />
            <Button variant='contained' onClick={run} disabled={loading || !customerId || !start || !end}>Run check</Button>
         </Stack>
         {loading && (data ? <LinearProgress aria-label='Refreshing invoice review' /> : <SectionSkeleton label="Loading invoice review" />)}
         {error && <LoadError message={error} onRetry={run} />}
         {!error && !loading && data?.transactions.length === 0 && <EmptyState title='No work entries in this period.' />}
         {a && a.flagged && (
            <Alert severity='warning'>
               This invoice ({formatMoney(a.current)}) is {a.ratio.toFixed(2)}× the trailing average ({formatMoney(a.lookbackAvg)}). Reason: {a.reason}.
            </Alert>
         )}
         {a && !a.flagged && (
            <Alert severity='success'>
               Invoice total looks normal: {formatMoney(a.current)} vs. trailing average {formatMoney(a.lookbackAvg)}.
            </Alert>
         )}
         {!error && data?.transactions.length > 0 && (
            <>
               <Typography variant='subtitle2'>{data.transactions.length} work entries · {formatMoney(data.totalSum)} total</Typography>
               <Table size='small'>
                  <TableHead>
                     <TableRow>
                        <TableCell>Date</TableCell>
                        <TableCell>Work description</TableCell>
                        <TableCell>Employee</TableCell>
                        <TableCell align='right'>Hours</TableCell>
                        <TableCell align='right'>Total</TableCell>
                     </TableRow>
                  </TableHead>
                  <TableBody>
                     {data.transactions.map(r => (
                        <TableRow key={r.transaction_id}>
                           <TableCell>{formatDate(r.transaction_date, { field: 'transaction_date' })}</TableCell>
                           <TableCell>{r.general_work_description}</TableCell>
                           <TableCell>{r.logged_for_user_display_name || '—'}</TableCell>
                           <TableCell align='right'>{formatQuantity(r.quantity)}</TableCell>
                           <TableCell align='right'>{formatMoney(r.total_transaction)}</TableCell>
                        </TableRow>
                     ))}
                  </TableBody>
               </Table>
            </>
         )}
      </Stack>
   );
}
