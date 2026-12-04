import { useContext, useEffect, useMemo, useState } from 'react';
import { Box, Button, Chip, Collapse, Skeleton, Stack, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { context } from '../../../App';
import { postInvoiceCreation } from '../../../Services/ApiCalls/PostCalls';
import LoadError from '../../../Components/LoadError';
import { sameEntity } from '../../../Components/BillingEntities/EntityPicker';
import { DetailRows, DetailSection } from '../../../Components/Design/DetailSection';
import { StatTile, StatTileGroup, SummaryCard } from '../../../Components/Design/SummaryCard';
import { formatDate, formatMoney } from '../../../Components/Design/gridFormatters';
import { phoenixToday } from '../../Invoices/CreateNewInvoice/billingPeriod';
import useRecurringPlans from './useRecurringPlans';

const money = (value, sign = 1) => formatMoney(String(value ?? '').trim() ? Number(value) * sign : null);
const balanceMoney = value => Number(value) < 0 ? `${money(value, -1)} credit` : money(value);
// Statement and plan dates are DATE columns: their calendar day, or a dash for a day that does not exist.
const date = value => formatDate(value, { calendarDate: true });
// An original statement has no parent or is its own. A later snapshot keeps the issue date and names the original.
const originalId = row => Number(row.parent_invoice_id || row.customer_invoice_id);
const isOriginal = row => row.parent_invoice_id == null || Number(row.parent_invoice_id) === Number(row.customer_invoice_id);
const issueDay = row => String(row.invoice_date ?? '').slice(0, 10);
// The database puts an original without a creation time first among those of its day.
const issuedAt = row => row.created_at ? Date.parse(row.created_at) : Infinity;
// The backend's order, newest first: issue date, creation time of the original, then row ID.
const newerIssueFirst = (a, b) => issueDay(b).localeCompare(issueDay(a))
   || (!a.issueTimeUnknown && !b.issueTimeUnknown && issuedAt(b) - issuedAt(a))
   || originalId(b) - originalId(a);
// The last statement among the profile's rows and the preview's open ones, which may be later snapshots.
function findLastStatement(history, open) {
   const originals = new Map();
   const add = row => { if (!originals.has(originalId(row))) originals.set(originalId(row), row); };
   history.filter(isOriginal).forEach(add);
   // A snapshot stands in for an original the profile lacks. Its own creation time is not the issue time.
   open.forEach(row => add(isOriginal(row) ? row : { ...row, issueTimeUnknown: true }));
   return [...originals.values()].sort(newerIssueFirst)[0];
}
const detailsKey = 'ds2.clientProfile.detailsOpen';
// Tighter than the shared card on phones.
const cardSx = { p: { xs: 1.5, sm: 2.5 } };

function BalanceSkeletons() {
   return (
      <StatTileGroup hero columns={5} role='status' aria-label='Loading balances'>
         {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} variant='rounded' height={94} />)}
      </StatTileGroup>
   );
}

function RowSkeletons({ label }) {
   return (
      <Box role='status' aria-label={label}>
         {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} height={22} />)}
      </Box>
   );
}

export default function CustomerProfile({ profileData, explained, heldContact, entityId, isDefaultBusiness, businessName, businessPicker, onEdit }) {
   const { loggedInUser: { accountID, userID, token } } = useContext(context);
   const customerData = profileData?.customerData?.customerData;
   const contact = customerData || heldContact;
   const [attempt, setAttempt] = useState(0);
   const [preview, setPreview] = useState(null);
   const [detailsOpen, setDetailsOpen] = useState(() => sessionStorage.getItem(detailsKey) !== 'false');
   const toggleDetails = () => {
      sessionStorage.setItem(detailsKey, String(!detailsOpen));
      setDetailsOpen(!detailsOpen);
   };

   useEffect(() => {
      if (!customerData || !entityId) return;
      let live = true;
      const configuration = {
         invoicesToCreate: [{ ...customerData, invoiceNote: '', showWriteOffs: false }],
         invoiceCreationSettings: { entityId, globalInvoiceNote: '', isCsvOnly: false, isFinalized: false, isRoughDraft: false }
      };
      const load = async () => {
         try {
            const result = await postInvoiceCreation(configuration, accountID, userID, token);
            if (result.status !== 200) throw new Error(result.message);
            const balance = result.invoicesWithDetail?.[0];
            if (!balance) throw new Error('Unable to load the invoice preview.');
            if (live) setPreview({ customerData, entityId, balance });
         } catch (error) {
            if (live) setPreview({ customerData, entityId, error: error.response?.data?.message || error.message || 'Unable to load the invoice preview.' });
         }
      };
      load();
      return () => { live = false; };
   }, [accountID, userID, token, customerData, entityId, attempt]);

   const current = preview?.customerData === customerData && preview?.entityId === entityId ? preview : null;
   const balance = current?.balance;
   const { outstandingInvoices, transactions, payments, invoiceTotal, remainingRetainer, retainerAppliedToInvoice } = balance || {};
   const outstanding = outstandingInvoices?.outstandingInvoiceRecords || [];
   const { plans, error: recurringFailure, retry: retryRecurring } = useRecurringPlans(contact?.customer_id, entityId, isDefaultBusiness);
   const invoiceData = profileData?.customerInvoiceData;
   const statementRows = useMemo(() => {
      const rows = [...(invoiceData?.customerInvoices || []), ...(invoiceData?.treeGrid?.rows || [])];
      for (let i = 0; i < rows.length; i++) {
         for (const child of rows[i].children || []) rows.push(child);
      }
      return rows;
   }, [invoiceData]);
   // A statement naming no business counts only for the default business.
   const ofThisBusiness = row => row.invoice_date && sameEntity(row, entityId, isDefaultBusiness);
   const historyHere = statementRows.filter(ofThisBusiness);
   const openHere = outstanding.filter(ofThisBusiness);
   // The last bill is the first outstanding statement, else the newest one of the profile.
   const lastBill = outstanding[0] || (balance && findLastStatement(historyHere, []));
   // The starting retainer is read from the last statement, even one paid to zero that the preview no longer lists.
   const startingStatement = findLastStatement(historyHere, openHere);
   // Any copy of that statement may carry the figure the first one lacks. A recorded zero is a value.
   const recorded = value => String(value ?? '').trim() !== '';
   const startingCopies = startingStatement
      ? [startingStatement, ...[...historyHere, ...openHere].filter(row => String(row.customer_invoice_id) === String(startingStatement.customer_invoice_id))]
      : [];
   const startingRetainers = startingCopies.find(row => recorded(row.total_retainers))?.total_retainers;
   const multipleOpen = balance ? (outstanding.length > 1 ? `Yes (${outstanding.length})` : 'No') : '—';
   const loadingBalances = !current && (!profileData || customerData);
   // The plans are their own read: they neither wait for the invoice preview nor show before they arrive.
   const loadingRecurring = !profileData || (!plans && !recurringFailure);
   // Ledger payments reduce the balance. Reverse that sign for the amount received.
   const receivedTotal = payments?.paymentsReceivedTotal;
   const received = recorded(receivedTotal) ? money(Number(receivedTotal) === 0 ? 0 : -receivedTotal) : 'unavailable';
   // The retainer on file when the last statement was issued, stored negative. Show it as funds held.
   // It is history, so a failed preview still shows it from the profile's statements.
   const startingRetainer = money(customerData && startingRetainers, -1);
   // "No statement" is only known once the balances or the profile's statements have been read.
   const statementsRead = balance || (customerData && (invoiceData?.customerInvoices || invoiceData?.treeGrid?.rows));
   const startingExplanation = statementsRead && startingRetainer === '—'
      ? 'No statement yet for this business.'
      : 'Unused retainer and prepayment funds on file when the last statement was issued.';
   // The parts of the backend's total, so the rows add up to the current balance.
   // Retainer draws are payments, so they are noted on that row and not listed again.
   const retainerDraws = Number(retainerAppliedToInvoice) ? ` (includes ${money(Math.abs(retainerAppliedToInvoice))} retainer)` : '';
   const separateWriteOffs = balance?.writeOffs?.writeOffTotal;
   const heldCreditApplied = balance?.heldCreditApplied;
   // Explain's engine balance counts for this client and business. It is as of Explain's work-through date, which
   // is labeled unless it is today, the date the preview (sending no date) uses.
   const explainedBalance = explained?.now?.balanceSource === 'engine' && recorded(explained.now.balance)
      && String(explained.customerId) === String(customerData?.customer_id) && Number(explained.entityId) === Number(entityId)
      ? explained.now.balance : null;
   // The preview's figure wins once it arrives; until then Explain's matching one stands in. Work through a date can
   // still include a recurring charge dated after it, so the early figure is an estimate for that work, not a balance as of the day.
   const currentBalance = balance ? invoiceTotal : explainedBalance;
   const balanceAsOf = !balance && explainedBalance != null && explained.workThroughDate !== phoenixToday()
      ? `Estimated balance for work through ${date(explained.workThroughDate)}` : null;
   // The breakdown comes from the preview, so its parts are pending until it arrives.
   const part = value => !balance && loadingBalances ? 'Pending' : value;
   const balanceTooltip = (
      <Stack spacing={1}>
         <Typography variant='caption'>Current balance is the outstanding statement balance plus unbilled billable work through today (net of job write-offs), plus payments not yet on a statement (which already include retainer draws) less separately counted write-offs and held receipt credit applied.</Typography>
         <DetailRows rows={[
            ['Outstanding statements', part(balanceMoney(outstandingInvoices?.outstandingInvoiceTotal))],
            ['Unbilled work', part(money(transactions?.transactionsTotal))],
            [`Payments not yet on a statement${retainerDraws}`, part(money(payments?.paymentTotal))],
            ...(Number(separateWriteOffs) ? [[Number(separateWriteOffs) < 0 ? 'Less separately counted write-offs' : 'Reversed write-offs', money(Math.abs(separateWriteOffs))]] : []),
            ...(heldCreditApplied != null ? [['Held receipt credit applied', money(heldCreditApplied, -1)]] : []),
            [balanceAsOf || 'Current balance', balanceMoney(currentBalance)]
         ]} />
      </Stack>
   );
   const paymentsTooltip = (
      <Stack spacing={1}>
         <Typography variant='caption'>Net payments posted since the last statement, including invoice-applied payments, applied receipt credit, retainer draws and reversals, but not unapplied receipt money or new retainer deposits. A retainer draw linked to unbilled work is instead counted when that work enters the billing period, whether the draw was posted before or after the last statement. The receipts total includes the retainer draws shown below, which count only draws not linked to an invoice.</Typography>
         <DetailRows rows={[['Receipts total', part(received)], ['Retainer draws not linked to an invoice', part(money(Math.abs(retainerAppliedToInvoice || 0)))]]} />
      </Stack>
   );

   const pendingValue = (value, ready = !loadingBalances) => ready ? value : <Skeleton width='60%' />;

   if (!contact) return (
      <SummaryCard label='Loading client summary' aria-busy='true' sx={cardSx} header={<Skeleton width='45%' height={42} />}>
         <BalanceSkeletons />
      </SummaryCard>
   );

   const { business_name, customer_name, customer_street, customer_city, customer_state, customer_zip } = contact;
   const [street, city, state, zip] = [customer_street, customer_city, customer_state, customer_zip].map(part => String(part ?? '').trim());
   const address = [street, [city, state].filter(Boolean).join(', '), zip].filter(Boolean).join(' ') || '—';
   const activeAddress = contact.is_this_address_active ? 'Yes' : 'No';
   const billingRows = [
      ['Billable', contact.is_billable ? 'Yes' : 'No'],
      ['Last billed / due', `${date(lastBill?.invoice_date)} / ${date(lastBill?.due_date)}`],
      ['Last statement balance', money(lastBill?.total_amount_due)],
      ['Multiple outstanding', multipleOpen],
      ['Outstanding total', balanceMoney(outstandingInvoices?.outstandingInvoiceTotal)],
      ['Starting retainers', startingRetainer, startingExplanation]
   ];

   const header = (
      <Stack direction='row' useFlexGap flexWrap='wrap' alignItems='center' justifyContent='space-between' gap={1.5}>
         <Stack direction='row' useFlexGap flexWrap='wrap' alignItems='center' gap={1}>
            {/* The client name is the profile page's title. */}
            <Typography component='h1' variant='h4' sx={{ overflowWrap: 'anywhere' }}>{business_name || customer_name}</Typography>
            <Chip size='small' label={contact.is_customer_active ? 'Active' : 'Inactive'} sx={contact.is_customer_active ? {
               color: 'primary.dark', bgcolor: theme => alpha(theme.palette.primary.main, 0.12)
            } : undefined} />
            <Chip size='small' label={contact.is_commercial_customer ? 'Commercial' : 'Individual'} />
            <Typography variant='caption' color='text.secondary'>Client #{contact.customer_id}</Typography>
         </Stack>
         <Stack direction='row' useFlexGap flexWrap='wrap' alignItems='center' gap={1} sx={{ maxWidth: '100%' }}>
            {businessPicker}
            {/* The details are unmounted while hidden, so they are referenced only while open. */}
            <Button size='small' color='inherit' aria-controls={detailsOpen ? 'client-details' : undefined} aria-expanded={detailsOpen} onClick={toggleDetails}>
               {detailsOpen ? 'Hide details' : 'Show details'}
            </Button>
            <Button size='small' variant='outlined' color='inherit' onClick={onEdit}>Edit client</Button>
         </Stack>
      </Stack>
   );

   return (
      <SummaryCard label='Client summary' sx={cardSx} header={header}>
         {/* Each tile shows what it already has. Only a figure still waiting on the invoice preview is a skeleton. */}
         <StatTileGroup {...(loadingBalances ? { role: 'status', 'aria-label': 'Loading balances', 'aria-busy': 'true' } : {})}>
            <StatTile hero title='Current balance' value={pendingValue(balanceMoney(currentBalance), !loadingBalances || explainedBalance != null)} note={balanceAsOf || (!loadingBalances && outstanding[0]?.due_date && `Due ${date(outstanding[0].due_date)}`)} explanation={balanceTooltip} />
            <StatTile title='Outstanding total' value={pendingValue(balanceMoney(outstandingInvoices?.outstandingInvoiceTotal))} note={!loadingBalances && `Multiple open: ${multipleOpen}`}
               explanation="The net balance on the client's latest statement(s) for this business, including carried-forward debt; credit balances reduce it and can make it negative." />
            <StatTile title='Charges this cycle' value={pendingValue(money(transactions?.transactionsTotal))} note={!loadingBalances && `Last billed ${date(lastBill?.invoice_date)}`}
               explanation='Billable work and charges not yet on a statement and dated through today, net of pending job write-offs; non-billable and future-dated entries are excluded.' />
            <StatTile title='Payments since last bill' value={pendingValue(balance ? received : '—')}
               note={Number(retainerAppliedToInvoice) ? `Received · Includes ${money(Math.abs(retainerAppliedToInvoice))} retainer draws not linked to an invoice` : 'Received'}
               explanation={paymentsTooltip} />
            {/* Before the preview arrives, the starting figure comes from the profile's loaded statements, which may lack a newer one. */}
            <StatTile title='Current retainer' value={pendingValue(money(remainingRetainer, -1))}
               note={customerData ? `Starting cycle: ${startingRetainer}${loadingBalances ? ' (latest loaded statement)' : ''}` : undefined}
               explanation={`Current: Unused retainer and prepayment funds now held for this client in the selected business. Starting cycle: ${startingExplanation}`} />
         </StatTileGroup>

         <Collapse in={detailsOpen} id='client-details' unmountOnExit>
            <Box sx={{
               display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1.15fr 1fr 0.95fr' }, gap: 2.5,
               pt: 2, borderTop: 1, borderColor: 'divider',
               '& > section + section': { pl: { lg: 2.5 }, borderLeft: { lg: 1 }, borderColor: { lg: 'divider' } }
            }}>
               <DetailSection title='Contact'>
                  <DetailRows rows={[
                     ['Company', business_name || customer_name], ['Contact name', customer_name || '—'],
                     ['Cell / email', [contact.customer_phone || '—', contact.customer_email || '—'].join(' · ')],
                     ['Billing address', address], ['Billing address active', activeAddress],
                     ['Mailing address', address], ['Mailing address active', activeAddress]
                  ]} />
               </DetailSection>
               <DetailSection title={`Billing & balances${businessName ? ` (${businessName})` : ''}`}>
                  {loadingBalances ? <RowSkeletons label='Loading billing and balances' /> : <DetailRows rows={billingRows} />}
               </DetailSection>
               <DetailSection title='Recurring plan'>
                  {loadingRecurring ? <RowSkeletons label='Loading recurring plan' /> : <>
                     <DetailRows rows={[['Recurring client', plans ? (plans.length ? 'Yes' : 'No') : '—']]} />
                     {(plans?.length ? plans : [null]).map(plan => {
                        const empty = '—';
                        return <DetailRows key={plan?.recurring_customer_id ?? 'empty'} rows={[
                           ['Recurring frequency', plan?.subscription_frequency ?? empty], ['Billing day', plan?.bill_on_date ?? empty],
                           ['Recurring amount', plan ? money(plan.recurring_bill_amount) : empty],
                           ['Recurring start', plan?.start_date ? date(plan.start_date) : empty], ['Recurring end', plan?.end_date ? date(plan.end_date) : empty]
                        ]} />;
                     })}
                  </>}
               </DetailSection>
            </Box>
         </Collapse>
         {recurringFailure && <LoadError message={`Recurring plans could not be loaded. ${recurringFailure}`} onRetry={retryRecurring} />}
         {current?.error && <LoadError message={current.error} onRetry={() => { setPreview(null); setAttempt(n => n + 1); }} />}
      </SummaryCard>
   );
}
