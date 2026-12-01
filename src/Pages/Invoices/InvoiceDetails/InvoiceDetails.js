import InvoiceCorrections from '../../Corrections/InvoiceCorrections';
import InvoiceHistory from './InvoiceHistory';
import { useContext, useState } from 'react';
import { Stack, Button, Box, Alert, Collapse, Typography } from '@mui/material';
import { fetchFileDownload } from '../../../Services/ApiCalls/FetchCalls';
import { context } from '../../../App';
import { DetailRows, DetailSection } from '../../../Components/Design/DetailSection';
import { StatTile, StatTileGroup, SummaryCard } from '../../../Components/Design/SummaryCard';
import { formatDate, formatMoney } from '../../../Components/Design/gridFormatters';

const detailsKey = 'ds2.invoiceDetails.detailsOpen';
const present = value => String(value ?? '').trim() !== '';
// Statement dates are calendar days, so the viewer's time zone must not move them.
const statementDate = value => formatDate(value, { calendarDate: true });
// Payments, write-offs and retainers are stored as negative amounts. Show them as amounts received or credited.
const credited = value => present(value) ? formatMoney(-Number(value)) : formatMoney(value);

export default function InvoiceDetails({ invoiceData, postStatus, setPostStatus }) {
   const {
      loggedInUser: { accountID, userID }
   } = useContext(context);

   const [currentBalance, setCurrentBalance] = useState(null);
   const [historyRevision, setHistoryRevision] = useState(0);
   // The history and corrections sections place their status chips here, in the summary header.
   const [statusSlot, setStatusSlot] = useState(null);
   const [detailsOpen, setDetailsOpen] = useState(() => sessionStorage.getItem(detailsKey) !== 'false');
   const toggleDetails = () => {
      sessionStorage.setItem(detailsKey, String(!detailsOpen));
      setDetailsOpen(!detailsOpen);
   };
   const { invoiceDetails = {} } = invoiceData ?? {};

   const {
      beginning_balance,
      customer_city,
      customer_email,
      customer_id,
      customer_info_id,
      customer_invoice_id,
      customer_name,
      customer_phone,
      customer_state,
      customer_street,
      customer_zip,
      due_date,
      end_date,
      fully_paid_date,
      invoice_date,
      invoice_file_location,
      invoice_number,
      remaining_balance_on_invoice,
      start_date,
      total_amount_due,
      total_charges,
      total_payments,
      total_retainers,
      total_write_offs
   } = invoiceDetails;

   // A blank balance is a missing one; zero is a balance.
   const latestBalance = [currentBalance, invoiceDetails.current_remaining_balance].find(present);
   const hasLatestBalance = latestBalance !== undefined;
   let balance = {
      note: 'Latest recorded balance',
      explanation: 'The balance of this invoice including later payments and corrections. It can differ from the original statement.'
   };
   if (!hasLatestBalance) {
      balance = present(remaining_balance_on_invoice)
         ? { note: 'Statement balance shown', explanation: "No current balance is available, so this shows this statement's recorded remaining balance." }
         : { note: 'Balance unavailable', explanation: 'Neither a current balance nor a statement balance is recorded for this invoice.' };
   }

   let dueDate = statementDate(due_date);
   // A credit statement keeps its recorded date; without one there is no date to show.
   if (Number(total_amount_due) < 0) dueDate = due_date ? `${dueDate} (No payment due)` : 'No payment due';

   const handleSubmit = async () => {
      // Re download the invoice file
      const downloadedPdfFile = await fetchFileDownload(invoice_file_location, 'zipped_invoice.zip', accountID, userID);
      setPostStatus(downloadedPdfFile);
   };

   const totalLabel = Number(total_amount_due) < 0 ? 'Issued credit balance' : 'Total amount due';
   const totalBreakdown = [
      ['Beginning balance', beginning_balance, formatMoney],
      ['Plus charges', total_charges, formatMoney],
      ['Less payments received', total_payments, credited],
      ['Less write-offs credited', total_write_offs, credited],
      ['Less retainers applied', total_retainers, credited]
   ].filter(([, value]) => present(value)).map(([label, value, format]) => [label, format(value)]);
   const paymentParts = [total_payments, total_retainers].filter(present);
   const paymentsAndRetainers = paymentParts.length ? credited(paymentParts.reduce((sum, value) => sum + Number(value), 0)) : formatMoney(null);

   const header = (
      <Stack direction='row' useFlexGap flexWrap='wrap' alignItems='flex-start' justifyContent='space-between' gap={2}>
         <Box sx={{ minWidth: 0 }}>
            <Stack direction='row' useFlexGap flexWrap='wrap' alignItems='center' gap={1}>
               <Typography component='h2' variant='h4' sx={{ overflowWrap: 'anywhere' }}>Invoice {invoice_number}</Typography>
               <Stack ref={setStatusSlot} direction='row' useFlexGap flexWrap='wrap' gap={1} />
            </Stack>
            <Typography variant='subtitle1' sx={{ overflowWrap: 'anywhere' }}>{customer_name}</Typography>
         </Box>
         <Box sx={{ minWidth: 280, maxWidth: '100%' }}>
            <DetailRows rows={[['Invoice date', statementDate(invoice_date)], ['Due date', dueDate]]} />
         </Box>
         <Stack direction='row' useFlexGap flexWrap='wrap' alignItems='center' gap={1}>
            {/* The details are unmounted while hidden, so they are referenced only while open. */}
            <Button size='small' color='inherit' aria-controls={detailsOpen ? 'invoice-details' : undefined} aria-expanded={detailsOpen} onClick={toggleDetails}>
               {detailsOpen ? 'Hide details' : 'Show details'}
            </Button>
            <Button size='small' variant='outlined' onClick={handleSubmit}>Download Invoice</Button>
         </Stack>
      </Stack>
   );

   return (
      <>
         {Number(total_amount_due) < 0 && <Alert severity='info' sx={{ mb: 2 }}>Credit statement — no payment due at issuance. Finalize means sent and locked; later activity appears in the current balance.</Alert>}
         <SummaryCard label='Invoice summary' header={header}>
            <StatTileGroup columns={3}>
               <StatTile hero title={totalLabel} value={formatMoney(total_amount_due)} note='As recorded on this statement'
                  explanation={<DetailRows rows={[...totalBreakdown, [totalLabel, formatMoney(total_amount_due)]]} />} />
               <StatTile title='Current balance' value={formatMoney(hasLatestBalance ? latestBalance : remaining_balance_on_invoice)}
                  note={balance.note}
                  explanation={balance.explanation} />
               <StatTile title='Amount remaining' value={formatMoney(remaining_balance_on_invoice)} note='This statement'
                  explanation="This statement's recorded remaining balance." />
               <StatTile title='Charges' value={formatMoney(total_charges)} note='On this statement'
                  explanation='Total charges recorded on this statement.' />
               <StatTile title='Payments & retainers' value={paymentsAndRetainers} note={`Payments ${credited(total_payments)} · Retainers ${credited(total_retainers)}`}
                  explanation='Payments received plus retainers applied, as recorded on this statement.' />
               <StatTile title='Write-offs' value={credited(total_write_offs)} note='Credited'
                  explanation='Amounts written off, as recorded on this statement.' />
            </StatTileGroup>

            <Collapse in={detailsOpen} id='invoice-details' unmountOnExit>
               <Box sx={{
                  display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1.15fr 1fr 0.95fr' }, gap: 2.5,
                  pt: 2, borderTop: 1, borderColor: 'divider',
                  '& > section + section': { pl: { lg: 2.5 }, borderLeft: { lg: 1 }, borderColor: { lg: 'divider' } }
               }}>
                  <DetailSection title='Client'>
                     <DetailRows rows={[
                        ['Billing address', <>{customer_street}<br />{customer_city} {customer_state}, {customer_zip}</>],
                        ['Client phone', customer_phone || '—'],
                        ['Email', customer_email || '—'],
                        ['Client ID row ID', customer_id ?? '—'],
                        ['Client address row ID', customer_info_id ?? '—']
                     ]} />
                  </DetailSection>
                  <DetailSection title='Statement record'>
                     <DetailRows rows={[
                        ['Data start date', statementDate(start_date)],
                        ['Data end date', statementDate(end_date)],
                        ['Fully paid date', fully_paid_date ? statementDate(fully_paid_date) : 'Outstanding'],
                        ['Invoice row ID', customer_invoice_id ?? '—']
                     ]} />
                  </DetailSection>
                  <DetailSection title='Statement totals'>
                     <DetailRows rows={[
                        ['Beginning balance', formatMoney(beginning_balance)],
                        ['Payments received', credited(total_payments)],
                        ['Retainers applied', credited(total_retainers)]
                     ]} />
                  </DetailSection>
               </Box>
            </Collapse>
         </SummaryCard>
         {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'} sx={{ mb: 2 }}>{postStatus.message}</Alert>}
         <InvoiceHistory invoiceID={customer_invoice_id} onBalanceChange={setCurrentBalance} revision={historyRevision} statusSlot={statusSlot} />
         <InvoiceCorrections invoiceID={customer_invoice_id} onChanged={() => setHistoryRevision(previous => previous + 1)} statusSlot={statusSlot} />
      </>
   );
}
