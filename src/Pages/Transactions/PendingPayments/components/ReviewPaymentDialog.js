import CustomerPicker,{useCustomerChoices} from '../../../../Components/Lookups/CustomerPicker';
import EntityPicker from '../../../../Components/BillingEntities/EntityPicker';
import React, { useState, useEffect, useContext } from 'react';
import { Dialog, DialogTitle, DialogContent, Box, Button, TextField, Autocomplete, Stack, Alert, Typography, Divider } from '@mui/material';
import { DatePicker, LocalizationProvider } from '@mui/x-date-pickers';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import dayjs from 'dayjs';
import { context } from '../../../../App';
import { approvePendingPaymentAtomic, isApprovalRouteMissing, APPROVAL_UNAVAILABLE_MESSAGE } from '../../../../Services/ApiCalls/PendingPaymentsCalls';
import { fetchCustomerProfileInformation } from '../../../../Services/ApiCalls/FetchCalls';
import { formObjectForPaymentPost } from '../../../../Services/SharedPostObjects/SharedPostObjects';
import { getOpenInvoicesForPayment } from '../../../../Services/SharedFunctions';
import PaymentPdfPreview from './PaymentPdfPreview';
import LoadError from '../../../../Components/LoadError';

const PAYMENT_METHODS = ['Cash', 'Check', 'Credit Card', 'Debit Card', 'ACH', 'Other'];

export default function ReviewPaymentDialog({ open, onClose, pendingPayment, customerData, setCustomerData, onApproved }) {
   const { loggedInUser } = useContext(context);
   const { accountID, userID, token } = loggedInUser;

   const clientChoices=useCustomerChoices(customerData,open?(pendingPayment?.customer_name||''):'',pendingPayment?.customer_id);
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
   const [invoiceNumber, setInvoiceNumber] = useState('');
   const [customerInvoices, setCustomerInvoices] = useState([]);
   const [invoicesLoading, setInvoicesLoading] = useState(false);
   const [invoicesFailed, setInvoicesFailed] = useState(false);
   const [invoicesAttempt, setInvoicesAttempt] = useState(0);
   const [submitting, setSubmitting] = useState(false);
   const [feedback, setFeedback] = useState(null);

   // Pre-fill form when pending payment changes
   useEffect(() => {
      if (!pendingPayment || !open) return;

      const amount = pendingPayment.payment_amount ? Math.abs(Number(pendingPayment.payment_amount)) : '';
      setEntityId(v=>pendingPayment.billing_entity_id || v);
      setPaymentAmount(amount);
      setPaymentDate(pendingPayment.payment_date ? dayjs(pendingPayment.payment_date) : dayjs());
      setFormOfPayment(pendingPayment.form_of_payment || 'Check');
      setReferenceNumber(pendingPayment.payment_reference_number || '');
      setNote(pendingPayment.note || '');
      setInvoiceNumber(pendingPayment.customer_invoice_id || '');
      setSelectedInvoice(null);
      setSelectedJob(null);
      setFeedback(null);

      // Try to match customer
      const matchedId = pendingPayment.matched_customer_id || pendingPayment.customer_id;
      if (matchedId) {
         const matched = customers.find(c => c.customer_id === Number(matchedId));
         setSelectedCustomer(matched || null);
      } else {
         setSelectedCustomer(null);
      }
   }, [pendingPayment, open, customers]);

   // Load customer invoices when customer changes
   useEffect(() => {
      setInvoicesFailed(false);
      setInvoicesLoading(false);
      if(!entityId){setCustomerInvoices([]);return;}
      if (!selectedCustomer) {
         setCustomerInvoices([]);
         return;
      }
      let live=true;
      setCustomerInvoices([]);
      setInvoicesLoading(true);
      const loadInvoices = async () => {
         try {
            const profileData = await fetchCustomerProfileInformation(accountID, userID, selectedCustomer.customer_id, token,entityId,'invoices');
            if(!live)return;
            // A failed lookup resolves with an error status; it is not a client with no invoices.
            if (profileData?.status && profileData.status !== 200) throw new Error(profileData.message);
            const invoices = profileData?.customerInvoiceData?.customerInvoices || [];
            // Current chain(s) only — listing every row with a remaining balance
            // offered absorbed chains and intermediate snapshots with stale
            // amounts, and payments tagged to those never reached a bill.
            const outstandingInvoices = getOpenInvoicesForPayment(invoices.filter(r=>Number(r.billing_entity_id)===Number(entityId)));
            setCustomerInvoices(outstandingInvoices);

            // Auto-match invoice if pending payment has one
            if (invoiceNumber) {
               const matchingInv = outstandingInvoices.find(inv => String(inv.invoice_number) === String(invoiceNumber) || String(inv.customer_invoice_id) === String(invoiceNumber));
               if (matchingInv) setSelectedInvoice(matchingInv);
            }
         } catch (err) {
            console.error('Error loading customer invoices:', err);
            if (live) setInvoicesFailed(true);
         } finally {
            if (live) setInvoicesLoading(false);
         }
      };
      loadInvoices();
      return()=>{live=false;};
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [selectedCustomer,entityId,invoicesAttempt]);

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
         setFeedback({ type: 'error', message: 'Please select a customer.' });
         return;
      }
      if (!selectedInvoice) {
         setFeedback({ type: 'error', message: 'Please select an invoice to apply this payment to.' });
         return;
      }
      if (!paymentAmount || Number(paymentAmount) <= 0) {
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
         <DialogTitle>Review & Approve Payment</DialogTitle>
         <DialogContent>
            <Box sx={{ display: 'flex', gap: 3, mt: 1 }}>
               {/* Left: Payment Form */}
               <Box sx={{ flex: '0 0 55%' }}>
                  <Stack spacing={2}>
                     {/* Original OCR name (read-only) */}
                     <TextField
                        label='Original Customer Name (OCR)'
                        value={pendingPayment.customer_name || ''}
                        variant='standard'
                        fullWidth
                        InputProps={{ readOnly: true }}
                        sx={{ '& .MuiInput-input': { color: 'text.secondary' } }}
                     />

                     {/* Customer selection */}
                     <CustomerPicker customerData={customerData} label='Customer' required size='small' fullWidth value={selectedCustomer} onChange={value=>{setSelectedCustomer(value);setSelectedInvoice(null);setSelectedJob(null);}}/>

                     <EntityPicker value={entityId} customerId={selectedCustomer?.customer_id} onChange={value => {
                        setEntityId(value);
                        setSelectedInvoice(null);
                        if (value && feedback?.field === 'business') setFeedback(null);
                     }} />
                     {/* Invoice selection */}
                     <Autocomplete
                        size='small'
                        value={selectedInvoice}
                        onChange={(_, value) => setSelectedInvoice(value)}
                        options={customerInvoices}
                        getOptionLabel={option => {
                           const num = option.invoice_number || `#${option.customer_invoice_id}`;
                           const bal = Math.abs(option.remaining_balance_on_invoice || 0).toFixed(2);
                           return `${num} — $${bal} remaining`;
                        }}
                        isOptionEqualToValue={(option, value) => option.customer_invoice_id === value?.customer_invoice_id}
                        renderInput={params => <TextField {...params} label='Invoice' variant='standard' required />}
                        fullWidth
                        loading={invoicesLoading}
                        noOptionsText={invoicesFailed ? 'Invoices could not be loaded' : selectedCustomer ? 'No unpaid invoices' : 'Select a customer first'}
                     />
                     {invoicesFailed && <LoadError message={`Invoices for ${selectedCustomer?.display_name} could not be loaded.`} onRetry={() => setInvoicesAttempt(n => n + 1)} />}

                     <Divider sx={{ my: 1 }} />

                     {/* Payment details */}
                     <LocalizationProvider dateAdapter={AdapterDayjs}>
                        <DatePicker
                           label='Payment Date'
                           value={paymentDate}
                           onChange={value => setPaymentDate(value)}
                           slotProps={{ textField: { variant: 'standard', fullWidth: true, size: 'small' } }}
                        />
                     </LocalizationProvider>

                     <Autocomplete
                        size='small'
                        value={formOfPayment}
                        onChange={(_, value) => setFormOfPayment(value)}
                        options={PAYMENT_METHODS}
                        renderInput={params => <TextField {...params} label='Form of Payment' variant='standard' />}
                        fullWidth
                     />

                     <TextField
                        label='Payment Reference Number'
                        value={referenceNumber}
                        onChange={e => setReferenceNumber(e.target.value)}
                        variant='standard'
                        fullWidth
                     />

                     <TextField
                        label='Payment Amount'
                        type='number'
                        value={paymentAmount}
                        onChange={e => setPaymentAmount(e.target.value)}
                        variant='standard'
                        fullWidth
                        required
                     />

                     <TextField
                        label='Note'
                        value={note}
                        onChange={e => setNote(e.target.value)}
                        variant='standard'
                        fullWidth
                        multiline
                        maxRows={3}
                     />

                     <Typography variant='caption' color='text.secondary'>
                        Source file: {pendingPayment.source_file}
                     </Typography>

                     <Box sx={{ display: 'flex', gap: 2, mt: 2 }}>
                        <Button variant='contained' color='primary' onClick={handleSubmit} disabled={submitting || feedback?.type === 'success'}>
                           {submitting ? 'Processing...' : 'Approve & Submit Payment'}
                        </Button>
                        <Button variant='outlined' onClick={onClose} disabled={submitting}>
                           Cancel
                        </Button>
                     </Box>

                     {feedback && (
                        <Alert severity={feedback.type} sx={{ mt: 1 }}>{feedback.message}</Alert>
                     )}
                  </Stack>
               </Box>

               {/* Right: PDF Preview */}
               <Box sx={{ flex: '0 0 43%', borderLeft: '1px solid', borderColor: 'divider', pl: 3 }}>
                  <Typography variant='subtitle2' sx={{ mb: 1 }}>Source Document</Typography>
                  <PaymentPdfPreview fileName={pendingPayment.source_file} />
               </Box>
            </Box>
         </DialogContent>
      </Dialog>
   );
}
