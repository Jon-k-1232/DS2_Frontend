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
// Payments, write-offs and retainers are stored as negative amounts. Show them as amounts received, credited or held.
const credited = value => present(value) ? formatMoney(-Number(value)) : formatMoney(value);
// total_retainers is the unused retainer balance on file at issue. It is never part of the amount due.
const retainerOnFileLabel = 'Unused retainer on file at issue (not deducted)';
const cents = value => Math.round(Number(value || 0) * 100);
// The parts of the amount due as the issue record holds them, when it holds all four.
const issuedParts = payload => {
   const beginning_balance = payload?.outstandingInvoices?.outstandingInvoiceTotal;
   const total_charges = payload?.transactions?.transactionsTotal;
   const payments = payload?.payments?.paymentTotal;
   const total_write_offs = payload?.writeOffs?.writeOffTotal;
   if (![beginning_balance, total_charges, payments, total_write_offs].every(present)) return null;
   return { beginning_balance, total_charges, total_payments: Number(payments) - Number(payload.heldCreditApplied || 0), total_write_offs };
};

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
      sent_locked,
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
      explanation: "The latest balance on this statement's own record, which shows $0.00 once the debt is carried to a newer statement, even if unpaid."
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
   // Later payments and write-offs change the invoice row of a statement that is not locked, but not its issued total.
   const parts = issuedParts(invoiceData?.sentHistory?.issue?.payload) ?? invoiceDetails;
   const breakdownParts = [
      ['Beginning balance', 'Recorded beginning balance', parts.beginning_balance, formatMoney],
      ['Plus charges', 'Recorded charges', parts.total_charges, formatMoney],
      ['Less payments and held credit', 'Recorded payments and held credit', parts.total_payments, credited],
      ['Less write-offs credited', 'Recorded write-offs', parts.total_write_offs, credited]
   ].filter(([, , value]) => present(value));
   // The stored signs add: beginning balance + charges + payments + write-offs.
   const reconciles = present(total_amount_due)
      && breakdownParts.reduce((sum, [, , value]) => sum + cents(value), 0) === cents(total_amount_due);
   const totalBreakdown = breakdownParts.map(([label, recordedLabel, value, format]) => [reconciles ? label : recordedLabel, format(value)]);
   // The payment and write-off tiles read the row, so on an unlocked statement they can move after issue.
   const laterActivity = entries => sent_locked ? '' : ` This statement is not locked, so this recorded total can include ${entries} posted after issue.`;
   // Listed after the total, for information.
   const retainerOnFile = present(total_retainers) ? [[retainerOnFileLabel, credited(total_retainers)]] : [];
   const totalExplanation = (
      <Stack spacing={1}>
         <Typography variant='caption'>Total amount due is the beginning balance plus charges, less payments and held credit counted on the statement and separately counted write-offs. The retainer figure is unused funds on file and is not subtracted.</Typography>
         {!reconciles && totalBreakdown.length > 0 && (
            <Typography variant='caption'>The recorded figures below do not add up to the issued total, so they cannot reconstruct it. They may include activity posted after issue.</Typography>
         )}
         <DetailRows rows={[...totalBreakdown, [totalLabel, formatMoney(total_amount_due)], ...retainerOnFile]} />
      </Stack>
   );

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
            <Button size='small' variant='outlined' onClick={handleSubmit}>Download invoice</Button>
         </Stack>
      </Stack>
   );

   return (
      <>
         {Number(total_amount_due) < 0 && <Alert severity='info' sx={{ mb: 2 }}>Credit statement — no payment due at issuance. Finalize means sent and locked; later activity appears in the current balance.</Alert>}
         <SummaryCard label='Invoice summary' header={header}>
            <StatTileGroup columns={3}>
               <StatTile hero title={totalLabel} value={formatMoney(total_amount_due)} note='As recorded on this statement'
                  explanation={totalExplanation} />
               <StatTile title='Current balance' value={formatMoney(hasLatestBalance ? latestBalance : remaining_balance_on_invoice)}
                  note={balance.note}
                  explanation={balance.explanation} />
               <StatTile title='Amount remaining' value={formatMoney(remaining_balance_on_invoice)} note='This statement'
                  explanation="This statement's recorded remaining balance." />
               <StatTile title='Charges' value={formatMoney(total_charges)} note='On this statement'
                  explanation='Billable charges recorded on this statement, net of any job write-offs folded into the job totals.' />
               <StatTile title='Payments & credit' value={credited(total_payments)} note={`Unused retainer on file: ${credited(total_retainers)} (not deducted)`}
                  explanation={`Payments and held credit counted on this statement. The unused retainer balance at issue is shown separately and was not applied to the amount due.${laterActivity('payments and reversals')}`} />
               <StatTile title='Write-offs' value={credited(total_write_offs)} note='Credited'
                  explanation={`Write-offs counted separately on this statement, excluding job write-offs folded into charges and those already reflected in the beginning balance.${laterActivity('write-offs')}`} />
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
                        ['Payments and held credit', credited(total_payments)],
                        [retainerOnFileLabel, credited(total_retainers)]
                     ]} />
                  </DetailSection>
               </Box>
            </Collapse>
         </SummaryCard>
         {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'} sx={{ mb: 2 }}>{postStatus.message}</Alert>}
         <InvoiceHistory invoiceID={customer_invoice_id} invoiceNumber={invoice_number} onBalanceChange={setCurrentBalance} revision={historyRevision} statusSlot={statusSlot} />
         <InvoiceCorrections invoiceID={customer_invoice_id} onChanged={() => setHistoryRevision(previous => previous + 1)} statusSlot={statusSlot} />
      </>
   );
}
