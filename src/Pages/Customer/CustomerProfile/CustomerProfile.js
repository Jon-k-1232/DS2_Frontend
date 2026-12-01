import { useContext, useEffect, useId, useMemo, useState } from 'react';
import { Alert, Box, Button, Chip, Collapse, Paper, Skeleton, Stack, Tooltip, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import dayjs from 'dayjs';
import { context } from '../../../App';
import { postInvoiceCreation } from '../../../Services/ApiCalls/PostCalls';
import LoadError from '../../../Components/LoadError';
import useRecurringPlans from './useRecurringPlans';

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const money = (value, sign = 1) => String(value ?? '').trim() && Number.isFinite(Number(value)) ? dollars.format(Number(value) * sign || 0) : '—';
const date = value => value ? dayjs(String(value).slice(0, 10)).format('MMM D, YYYY') : '—';
const detailsKey = 'ds2.clientProfile.detailsOpen';

const tileGrid = {
   display: 'grid', gap: 1.5,
   gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', lg: 'minmax(0, 1.35fr) repeat(4, minmax(0, 1fr))' }
};

function StatTile({ title, value, note, explanation, hero }) {
   return (
      <Tooltip arrow describeChild placement='top' title={explanation}>
         <Stack tabIndex={0} role='group' aria-label={title} spacing={0.5} sx={{
            p: 1.5, borderRadius: 1, border: 1, overflowWrap: 'anywhere', cursor: 'help',
            borderColor: hero ? theme => alpha(theme.palette.primary.main, 0.35) : 'divider',
            bgcolor: hero ? theme => alpha(theme.palette.primary.main, 0.05) : 'grey.100',
            '&:hover, &:focus-visible': { borderColor: 'primary.main' }
         }}>
            <Stack direction='row' alignItems='center' justifyContent='space-between' gap={0.5}>
               <Typography variant='caption' color={hero ? 'primary.dark' : 'text.secondary'} fontWeight={600}>{title}</Typography>
               <Box component='span' aria-hidden='true' sx={{ border: 1, borderColor: 'divider', borderRadius: '50%', px: 0.5, fontSize: 10 }}>?</Box>
            </Stack>
            <Typography fontSize={hero ? 25 : 19} fontWeight={700}>{value}</Typography>
            <Typography variant='caption' color='text.secondary'>{note}</Typography>
         </Stack>
      </Tooltip>
   );
}

function DetailRows({ rows }) {
   const sectionId = useId();
   return (
      <Box component='dl' sx={{
         m: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 0.9fr) minmax(0, 1fr)', gap: '5px 10px',
         fontSize: 13, fontVariantNumeric: 'tabular-nums', '& dt': { opacity: 0.8 }, '& dd': { m: 0, overflowWrap: 'anywhere' }
      }}>
         {rows.map(([label, value], index) => (
            <Box key={label} sx={{ display: 'contents' }}>
               <dt id={`${sectionId}-${index}`}>{label}</dt>
               <dd aria-labelledby={`${sectionId}-${index}`}>{value}</dd>
            </Box>
         ))}
      </Box>
   );
}

function DetailSection({ title, children }) {
   return (
      <Stack component='section' spacing={1} sx={{ minWidth: 0 }}>
         <Typography component='h3' variant='overline' color='text.secondary'>{title}</Typography>
         {children}
      </Stack>
   );
}

function BalanceSkeletons() {
   return (
      <Box sx={tileGrid} role='status' aria-label='Loading balances'>
         {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} variant='rounded' height={94} />)}
      </Box>
   );
}

function RowSkeletons({ label }) {
   return (
      <Box role='status' aria-label={label}>
         {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} height={22} />)}
      </Box>
   );
}

export default function CustomerProfile({ profileData, heldContact, entityId, isDefaultBusiness, businessName, businessPicker, onEdit }) {
   const { loggedInUser: { accountID, userID, token } } = useContext(context);
   const customerData = profileData?.customerData?.customerData;
   const contact = customerData || heldContact;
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
            if (live) setPreview({ customerData, entityId, balance: result.invoicesWithDetail?.[0] || {} });
         } catch (error) {
            if (live) setPreview({ customerData, entityId, error: error.response?.data?.message || error.message || 'Unable to load the invoice preview.' });
         }
      };
      load();
      return () => { live = false; };
   }, [accountID, userID, token, customerData, entityId]);

   const current = preview?.customerData === customerData && preview?.entityId === entityId ? preview : null;
   const balance = current?.balance;
   const { outstandingInvoices, transactions, payments, retainers, invoiceTotal, remainingRetainer, retainerAppliedToInvoice } = balance || {};
   const outstanding = outstandingInvoices?.outstandingInvoiceRecords || [];
   const { plans, error: recurringFailure, retry: retryRecurring } = useRecurringPlans(contact?.customer_id, entityId, isDefaultBusiness);
   const invoiceData = profileData?.customerInvoiceData;
   const newestStatement = useMemo(() => {
      const rows = [...(invoiceData?.customerInvoices || []), ...(invoiceData?.treeGrid?.rows || [])];
      for (let i = 0; i < rows.length; i++) {
         for (const child of rows[i].children || []) rows.push(child);
      }
      return rows
         .filter(row => row.parent_invoice_id == null && row.invoice_date)
         .sort((a, b) => dayjs(b.invoice_date).valueOf() - dayjs(a.invoice_date).valueOf()
            || b.customer_invoice_id - a.customer_invoice_id)[0];
   }, [invoiceData]);
   const lastBill = outstanding[0] || (balance && newestStatement);
   const multipleOpen = balance ? (outstanding.length > 1 ? `Yes (${outstanding.length})` : 'No') : '—';
   const loadingBalances = !current && (!profileData || customerData);
   // The plans are their own read: they neither wait for the invoice preview nor show before they arrive.
   const loadingRecurring = !profileData || (!plans && !recurringFailure);
   // Ledger payments reduce the balance. Reverse that sign for the amount received.
   const received = -(payments?.paymentsReceivedTotal ?? 0) || 0;
   // Retainer credits also reduce the ledger balance. Display them as funds held.
   const startingRetainer = money(retainers?.retainerTotal, -1);
   const balanceTooltip = <DetailRows rows={[
      ['Outstanding invoices', money(outstandingInvoices?.outstandingInvoiceTotal)],
      ['Transactions this cycle', money(transactions?.transactionsTotal)],
      ['Payments this cycle', money(payments?.paymentTotal)],
      ['Retainers applied this cycle', money(retainerAppliedToInvoice)],
      ['Current balance', money(invoiceTotal)]
   ]} />;
   const paymentsTooltip = (
      <Stack spacing={1}>
         <Typography variant='caption'>All receipts since the last statement, including invoice-linked payments and retainer applications, counted once. Retainer payments below are included in the receipts total.</Typography>
         <DetailRows rows={[['Receipts total', money(received)], ['Retainer payment total', money(Math.abs(retainerAppliedToInvoice || 0))]]} />
      </Stack>
   );
   const paperStyle = { p: { xs: 1.5, sm: 2.5 }, borderRadius: 2, mb: 2, fontVariantNumeric: 'tabular-nums' };

   if (!contact) return (
      <Paper variant='outlined' component='section' aria-label='Loading client summary' aria-busy='true' sx={paperStyle}>
         <Skeleton width='45%' height={42} sx={{ mb: 2 }} />
         <BalanceSkeletons />
      </Paper>
   );

   const { business_name, customer_name, customer_street, customer_city, customer_state, customer_zip } = contact;
   const [street, city, state, zip] = [customer_street, customer_city, customer_state, customer_zip].map(part => String(part ?? '').trim());
   const address = [street, [city, state].filter(Boolean).join(', '), zip].filter(Boolean).join(' ') || '—';
   const activeAddress = contact.is_this_address_active ? 'Yes' : 'No';
   const billingRows = [
      ['Billable', contact.is_billable ? 'Yes' : 'No'],
      ['Last billed / Due', `${date(lastBill?.invoice_date)} / ${date(lastBill?.due_date)}`],
      ['Last statement balance', money(lastBill?.total_amount_due)],
      ['Multiple outstanding', multipleOpen],
      ['Outstanding total', money(outstandingInvoices?.outstandingInvoiceTotal)],
      ['Starting retainers', startingRetainer]
   ];

   return (
      <Paper component='section' aria-label='Client summary' variant='outlined' sx={paperStyle}>
         <Stack spacing={2}>
            <Stack direction='row' useFlexGap flexWrap='wrap' alignItems='center' justifyContent='space-between' gap={1.5}>
               <Stack direction='row' useFlexGap flexWrap='wrap' alignItems='center' gap={1}>
                  <Typography component='h2' variant='h4' sx={{ overflowWrap: 'anywhere' }}>{business_name || customer_name}</Typography>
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

            {loadingBalances ? <BalanceSkeletons /> : (
               <Box sx={tileGrid}>
                  <StatTile hero title='Current Balance' value={money(invoiceTotal)} note={outstanding[0]?.due_date && `Due ${date(outstanding[0].due_date)}`} explanation={balanceTooltip} />
                  <StatTile title='Outstanding Total' value={money(outstandingInvoices?.outstandingInvoiceTotal)} note={`Multiple open: ${multipleOpen}`}
                     explanation='The total amount of all outstanding invoices unpaid to date.' />
                  <StatTile title='Charges This Cycle' value={money(transactions?.transactionsTotal)} note={`Last billed ${date(lastBill?.invoice_date)}`}
                     explanation='All charges, and time transactions are reflected.' />
                  <StatTile title='Payments Since Last Bill' value={balance ? money(received) : '—'}
                     note={Number(retainerAppliedToInvoice) ? `Received · Includes ${money(Math.abs(retainerAppliedToInvoice))} retainer` : 'Received'}
                     explanation={paymentsTooltip} />
                  <StatTile title='Current Retainer' value={money(remainingRetainer, -1)} note={`Starting cycle: ${startingRetainer}`}
                     explanation='The current total of all retainers held for this client. If a transaction in this cycle used a retainer, the amount is reflected. Starting cycle is the amount of the retainer at the start of the cycle.' />
               </Box>
            )}

            <Collapse in={detailsOpen} id='client-details' unmountOnExit>
               <Box sx={{
                  display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1.15fr 1fr 0.95fr' }, gap: 2.5,
                  pt: 2, borderTop: 1, borderColor: 'divider',
                  '& > section + section': { pl: { lg: 2.5 }, borderLeft: { lg: 1 }, borderColor: { lg: 'divider' } }
               }}>
                  <DetailSection title='Contact'>
                     <DetailRows rows={[
                        ['Company', business_name || customer_name], ['Contact name', customer_name || '—'],
                        ['Cell / Email', [contact.customer_phone || '—', contact.customer_email || '—'].join(' · ')],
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
                           const empty = plans ? 'N/A' : '—';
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
            {current?.error && <Alert severity='error'>{current.error}</Alert>}
         </Stack>
      </Paper>
   );
}
