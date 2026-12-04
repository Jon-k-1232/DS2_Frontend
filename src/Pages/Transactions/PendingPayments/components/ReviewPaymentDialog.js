import profileRows from '../../../../Services/profileRows';
import { amountFieldProps, isPositiveAmount } from '../../../../utils/moneyInput';
import { formatMoney } from '../../../../Components/Design/gridFormatters';
import CustomerPicker,{useCustomerChoices} from '../../../../Components/Lookups/CustomerPicker';
import EntityPicker from '../../../../Components/BillingEntities/EntityPicker';
import React, { useState, useEffect, useContext, useRef } from 'react';
import { Dialog, DialogTitle, DialogContent, DialogActions, Box, Button, CircularProgress, TextField, Autocomplete, Stack, Alert, Typography, Divider } from '@mui/material';
import { DatePicker, LocalizationProvider } from '@mui/x-date-pickers';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import dayjs from 'dayjs';
import { savedDay } from '../../../../Components/Design/gridFormatters';
import { context } from '../../../../App';
import { approvePendingPaymentAtomic, isApprovalRouteMissing, APPROVAL_UNAVAILABLE_MESSAGE } from '../../../../Services/ApiCalls/PendingPaymentsCalls';
import { fetchCustomerProfileInformation } from '../../../../Services/ApiCalls/FetchCalls';
import { formObjectForPaymentPost } from '../../../../Services/SharedPostObjects/SharedPostObjects';
import { getOpenInvoicesForPayment } from '../../../../Services/SharedFunctions';
import PaymentPdfPreview from './PaymentPdfPreview';
import usePreferredPaymentEntity from '../../TransactionForms/AddTransaction/FormSubComponents/usePreferredPaymentEntity';
import LoadError from '../../../../Components/LoadError';

const PAYMENT_METHODS = ['Cash', 'Check', 'Credit Card', 'Debit Card', 'ACH', 'Other'];

export default function ReviewPaymentDialog({ open, onClose, pendingPayment, customerData, setCustomerData, onApproved }) {
   const { loggedInUser } = useContext(context);
   const { accountID, userID, token } = loggedInUser;

   const importedClientId = pendingPayment?.matched_customer_id || pendingPayment?.customer_id;
   const clientChoices=useCustomerChoices(customerData,open?(pendingPayment?.customer_name||''):'',importedClientId);
   const customers=clientChoices.rows;
   const [entityId,setEntityId]=useState(null);
   const [selectedCustomer, setSelectedCustomer] = useState(null);
   const [selectedInvoice, setSelectedInvoice] = useState(null);
   const [selectedJob, setSelectedJob] = useState(null);
   const [paymentDate, setPaymentDate] = useState(dayjs());
   const [paymentAmount, setPaymentAmount] = useState('');
   const [formOfPayment, setFormOfPayment] = useState('Check');
   const [referenceNumber, setReferenceNumber] = useState('');
   const [note, setNote] = useState('');
   // The payment the draft below belongs to; null while the dialog is closed.
   const [draftPaymentId, setDraftPaymentId] = useState(null);
   const [customerInvoices, setCustomerInvoices] = useState([]);
   const [invoicesLoading, setInvoicesLoading] = useState(false);
   const [invoicesFailed, setInvoicesFailed] = useState(false);
   const [invoicesAttempt, setInvoicesAttempt] = useState(0);
   const [submitting, setSubmitting] = useState(false);
   const [feedback, setFeedback] = useState(null);
   const prefilledPaymentRef = useRef(null);
   // The imported record's client, until the directory supplies it or the user chooses one.
   const awaitedClientRef = useRef(null);
   // An imported record without a business gets the one the client's invoices point to.
   const business = usePreferredPaymentEntity(open && !pendingPayment?.billing_entity_id ? selectedCustomer?.customer_id : null, pendingPayment?.customer_invoice_id);

   // Fill the draft once per opened payment: later refreshes never overwrite the user's changes.
   useEffect(() => {
      if (!pendingPayment || !open) {
         prefilledPaymentRef.current = null;
         awaitedClientRef.current = null;
         setDraftPaymentId(null);
         return;
      }
      if (prefilledPaymentRef.current === pendingPayment.payment_id) return;
      prefilledPaymentRef.current = pendingPayment.payment_id;
      setDraftPaymentId(pendingPayment.payment_id);

      const amount = pendingPayment.payment_amount ? Math.abs(Number(pendingPayment.payment_amount)) : '';
      // Never carry the previous record's business into a newly opened one.
      setEntityId(pendingPayment.billing_entity_id || null);
      setPaymentAmount(amount);
      // A record without a date defaults to today; a saved date that is not a real day stays invalid.
      setPaymentDate(pendingPayment.payment_date ? savedDay(pendingPayment.payment_date) : dayjs());
      setFormOfPayment(pendingPayment.form_of_payment || 'Check');
      setReferenceNumber(pendingPayment.payment_reference_number || '');
      setNote(pendingPayment.note || '');
      setSelectedCustomer(null);
      setSelectedInvoice(null);
      setSelectedJob(null);
      setFeedback(null);
      awaitedClientRef.current = Number(importedClientId) || null;
   }, [pendingPayment, open, importedClientId]);

   // Client choices can arrive after the dialog opens; they fill only a client still unresolved.
   useEffect(() => {
      if (!open || !awaitedClientRef.current) return;
      const matched = customers.find(c => Number(c.customer_id) === awaitedClientRef.current);
      if (!matched) return;
      awaitedClientRef.current = null;
      setSelectedCustomer(matched);
   }, [pendingPayment, open, customers]);

   const customerId = selectedCustomer?.customer_id;
   const invoiceReference = pendingPayment?.customer_invoice_id || '';

   // Open invoices are read afresh for each opening, payment, invoice reference, client and business.
   useEffect(() => {
      setInvoicesFailed(false);
      setInvoicesLoading(false);
      setCustomerInvoices([]);
      if (!draftPaymentId || !entityId || !customerId) return;
      let live=true;
      setInvoicesLoading(true);
      const loadInvoices = async () => {
         try {
            const profileData = await fetchCustomerProfileInformation(accountID, userID, customerId, token,entityId,'invoices');
            if(!live)return;
            // A failed lookup resolves with an error status; it is not a client with no invoices.
            if (profileData?.status && profileData.status !== 200) throw new Error(profileData.message);
            const invoices = profileRows(profileData?.customerInvoiceData, 'customerInvoices');
            if (!invoices) throw new Error('Missing invoice data.');
            // Current chain(s) only — listing every row with a remaining balance
            // offered absorbed chains and intermediate snapshots with stale
            // amounts, and payments tagged to those never reached a bill.
            const outstandingInvoices = getOpenInvoicesForPayment(invoices, entityId);
            setCustomerInvoices(outstandingInvoices);

            // Keep a choice that is still open (with its fresh balance), else match the pending payment's invoice.
            const matching = invoiceReference
               ? outstandingInvoices.find(inv => String(inv.invoice_number) === String(invoiceReference) || String(inv.customer_invoice_id) === String(invoiceReference))
               : null;
            setSelectedInvoice(current => outstandingInvoices.find(inv => inv.customer_invoice_id === current?.customer_invoice_id) || matching || null);
         } catch (err) {
            console.error('Error loading customer invoices:', err);
            if (live) {
               setInvoicesFailed(true);
               setSelectedInvoice(null);
            }
         } finally {
            if (live) setInvoicesLoading(false);
         }
      };
      loadInvoices();
      return()=>{live=false;};
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [draftPaymentId,invoiceReference,customerId,entityId,invoicesAttempt]);

   const handleSubmit = async () => {
      // A second click while a request is in flight, or after the success
      // message (the dialog closes itself 1.2 s later), must not send another
      // approval: the backend would refuse it as already processed and that
      // refusal would replace the success message the accountant just read.
      if (submitting || feedback?.type === 'success') return;
      if (!entityId) {
         setFeedback({ type: 'error', field: 'business', message: 'Pick a business to approve this payment.' });
         return;
      }
      if (!selectedCustomer) {
         setFeedback({ type: 'error', message: 'Please select a client.' });
         return;
      }
      if (!selectedInvoice) {
         setFeedback({ type: 'error', message: 'Please select an invoice to apply this payment to.' });
         return;
      }
      if (!paymentDate?.isValid?.()) {
         setFeedback({ type: 'error', message: 'Please select a valid payment date.' });
         return;
      }
      if (!isPositiveAmount(paymentAmount)) {
         setFeedback({ type: 'error', message: 'Please enter a valid payment amount.' });
         return;
      }

      setSubmitting(true);
      setFeedback(null);

      try {
         // Build the payment object matching the existing payment form shape
         const paymentData = formObjectForPaymentPost({
            entityId,
            selectedCustomer,
            selectedInvoice,
            selectedJob,
            selectedTeamMember: { user_id: userID },
            selectedRetainer: null,
            selectedDate: paymentDate,
            isTransactionBillable: true,
            // Same contract as postNewPayment: a positive magnitude; the backend applies the credit sign.
            unitCost: Math.abs(Number(paymentAmount)),
            quantity: 1,
            formOfPayment,
            paymentReferenceNumber: referenceNumber,
            foundInvoiceID: selectedInvoice?.customer_invoice_id || null,
            note
         }, loggedInUser);

         // ONE atomic request creates the payment and marks the pending record
         // processed (POST /pending-payments/approve/:accountID/:userID). There is
         // deliberately no two-step fallback any more: the old create-then-mark
         // flow posted the payment first, and the legacy PUT it then relied on
         // now answers 410 — a retry after that would have posted the receipt
         // twice. A non-JSON 404 (route not deployed) is a hard stop, not a
         // reason to try another path; the API's own business-logic 404 comes
         // back as JSON with a numeric `status` like every other refusal.
         let result;
         try {
            result = await approvePendingPaymentAtomic(accountID, userID, pendingPayment.payment_id, paymentData, token);
         } catch (atomicError) {
            if (isApprovalRouteMissing(atomicError)) {
               setFeedback({ type: 'error', message: APPROVAL_UNAVAILABLE_MESSAGE });
               setSubmitting(false);
               return;
            }
            throw atomicError;
         }

         if (result.status !== 200) {
            setFeedback({ type: 'error', message: result.message || 'Failed to approve payment.' });
            setSubmitting(false);
            return;
         }

         // Both the atomic endpoint and the legacy createPayment response carry
         // the same refreshed-lists shape.
         if (result.paymentsList) {
            setCustomerData(prev => ({
               ...prev,
               paymentsList: result.paymentsList,
               invoicesList: result.invoicesList,
               accountRetainersList: result.accountRetainersList
            }));
         }

         setFeedback({ type: 'success', message: 'Payment approved and created successfully.' });
         setTimeout(() => {
            onApproved();
            onClose();
         }, 1200);
      } catch (error) {
         console.error('Error approving payment:', error);
         setFeedback({ type: 'error', message: error.response?.data?.message || error.message || 'An error occurred.' });
      } finally {
         setSubmitting(false);
      }
   };

   if (!pendingPayment) return null;

   return (
      <Dialog open={open} onClose={onClose} maxWidth='xl' fullWidth>
         <DialogTitle>Review & approve payment</DialogTitle>
         <DialogContent>
            <Box sx={{ display: 'flex', gap: 3, mt: 1 }}>
               {/* Left: Payment Form */}
               <Box sx={{ flex: '0 0 55%' }}>
                  <Stack spacing={2}>
                     {/* Original OCR name (read-only) */}
                     <TextField
                        label='Original client name (OCR)'
                        value={pendingPayment.customer_name || ''}
                        variant='outlined'
                        size='small'
                        fullWidth
                        InputProps={{ readOnly: true }}
                        sx={{ '& .MuiInputBase-input': { color: 'text.secondary' } }}
                     />

                     {/* Customer selection */}
                     <CustomerPicker customerData={customerData} label='Client' required size='small' fullWidth value={selectedCustomer} onChange={value=>{
                        // A different client needs its business worked out again.
                        if (selectedCustomer) setEntityId(pendingPayment.billing_entity_id || null);
                        awaitedClientRef.current = null;
                        setSelectedCustomer(value);setSelectedInvoice(null);setSelectedJob(null);
                     }}/>

                     <EntityPicker ignoreSaved value={entityId} customerId={selectedCustomer?.customer_id} preferredId={business.preferredId} awaitingPreference={!selectedCustomer || business.pending || Boolean(business.error)} onChange={value => {
                        setEntityId(value);
                        setSelectedInvoice(null);
                        if (value && feedback?.field === 'business') setFeedback(null);
                     }} />
                     {business.error && !entityId && (
                        <LoadError
                           message={`The billing business for ${selectedCustomer?.display_name} could not be worked out. ${business.error} Retry, or choose the billing business.`}
                           onRetry={business.retry}
                        />
                     )}
                     {/* Invoice selection */}
                     <Autocomplete
                        size='small'
                        value={selectedInvoice}
                        onChange={(_, value) => setSelectedInvoice(value)}
                        options={customerInvoices}
                        getOptionLabel={option => {
                           const num = option.invoice_number || `#${option.customer_invoice_id}`;
                           const balance = option.remaining_balance_on_invoice;
                           return `${num} — ${formatMoney(balance == null ? null : Math.abs(balance))} remaining`;
                        }}
                        isOptionEqualToValue={(option, value) => option.customer_invoice_id === value?.customer_invoice_id}
                        renderInput={params => <TextField {...params} label='Invoice' variant='outlined' size='small' required />}
                        fullWidth
                        loading={invoicesLoading}
                        noOptionsText={invoicesFailed ? 'Invoices could not be loaded' : selectedCustomer ? 'No unpaid invoices' : 'Select a client first'}
                     />
                     {invoicesFailed && <LoadError message={`Invoices for ${selectedCustomer?.display_name} could not be loaded.`} onRetry={() => setInvoicesAttempt(n => n + 1)} />}

                     <Divider sx={{ my: 1 }} />

                     {/* Payment details */}
                     <LocalizationProvider dateAdapter={AdapterDayjs}>
                        <DatePicker
                           label='Payment date'
                           value={paymentDate}
                           onChange={value => setPaymentDate(value)}
                           slotProps={{ textField: { variant: 'outlined', fullWidth: true, size: 'small' } }}
                        />
                     </LocalizationProvider>

                     <Autocomplete
                        size='small'
                        value={formOfPayment}
                        onChange={(_, value) => setFormOfPayment(value)}
                        options={PAYMENT_METHODS}
                        getOptionLabel={option => String(option ?? '').replace(/ Card$/, ' card')}
                        renderInput={params => <TextField {...params} label='Form of payment' variant='outlined' size='small' />}
                        fullWidth
                     />

                     <TextField
                        label='Payment reference number'
                        value={referenceNumber}
                        onChange={e => setReferenceNumber(e.target.value)}
                        variant='outlined'
                        size='small'
                        fullWidth
                     />

                     <TextField
                        label='Payment amount'
                        type='number'
                        value={paymentAmount}
                        {...amountFieldProps(paymentAmount)}
                        onChange={e => setPaymentAmount(e.target.value)}
                        variant='outlined'
                        size='small'
                        fullWidth
                        required
                     />

                     <TextField
                        label='Note'
                        value={note}
                        onChange={e => setNote(e.target.value)}
                        variant='outlined'
                        size='small'
                        fullWidth
                        multiline
                        maxRows={3}
                     />

                     <Typography variant='caption' color='text.secondary'>
                        Source file: {pendingPayment.source_file}
                     </Typography>

                     {feedback && (
                        <Alert severity={feedback.type} sx={{ mt: 1 }}>{feedback.message}</Alert>
                     )}
                  </Stack>
               </Box>

               {/* Right: PDF Preview */}
               <Box sx={{ flex: '0 0 43%', borderLeft: '1px solid', borderColor: 'divider', pl: 3 }}>
                  <Typography variant='subtitle2' sx={{ mb: 1 }}>Source document</Typography>
                  <PaymentPdfPreview fileName={pendingPayment.source_file} />
               </Box>
            </Box>
         </DialogContent>
         <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button variant='text' onClick={onClose} disabled={submitting}>
               Cancel
            </Button>
            <Button variant='contained' onClick={handleSubmit} disabled={submitting || feedback?.type === 'success'} aria-busy={submitting || undefined} startIcon={submitting ? <CircularProgress size={16} color='inherit' /> : undefined}>
               Approve payment
            </Button>
         </DialogActions>
      </Dialog>
   );
}
