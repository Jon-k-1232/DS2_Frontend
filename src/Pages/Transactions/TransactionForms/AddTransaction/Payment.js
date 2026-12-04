import profileRows from '../../../../Services/profileRows';
import { isPositiveAmount, positiveAmountMessage } from '../../../../utils/moneyInput';
import { apiErrorMessage } from '../../../../Services/apiErrorMessage';
import React, { useState, useEffect, useContext } from 'react';
import { Grid, Box, Typography, Alert, Stack, TextField, Checkbox, FormControlLabel } from '@mui/material';
import FormActions from '../../../../Components/Design/FormActions';
import dayjs from 'dayjs';
import InitialSelectionOptions from './FormSubComponents/InitialSelectionOptions';
import PaymentOptions from './FormSubComponents/PaymentOptions';
import usePreferredPaymentEntity from './FormSubComponents/usePreferredPaymentEntity';
import { postNewPayment } from '../../../../Services/ApiCalls/PostCalls';
import { formObjectForPaymentPost, amountMagnitude } from '../../../../Services/SharedPostObjects/SharedPostObjects';
import { fetchCustomerProfileInformation } from '../../../../Services/ApiCalls/FetchCalls';
import { context } from '../../../../App';
import LoadError from '../../../../Components/LoadError';
import InvoiceConfirmation from './FormSubComponents/InvoiceConfirmation';
import InformationDialog from '../../../../Components/Dialogs/InformationDialog';
import { formatMoney } from '../../../../Components/Design/gridFormatters';

const initialState = {
   selectedCustomer: null,
   selectedInvoice: null,
   selectedJob: null,
   selectedTeamMember: null,
   selectedRetainer: null,
   detailedJobDescription: '',
   selectedDate: dayjs(),
   isTransactionBillable: true,
   unitCost: '',
   quantity: 1,
   formOfPayment: null,
   paymentReferenceNumber: '',
   foundInvoiceID: null,
   note: '',
   holdAsPrepayment: false,
   captureOverpayment: false
};
// A blank form dated today: initialState's date is when this module loaded, which goes stale in a long session.
const emptyForm = () => ({ ...initialState, selectedDate: dayjs() });

export default function Payment({ customerData, setCustomerData }) {
   const { loggedInUser } = useContext(context);
   const { accountID, userID, token } = loggedInUser;

   const [postStatus, setPostStatus] = useState(null);
   const [submitting, setSubmitting] = useState(false);
   const [selectedItems, setSelectedItems] = useState(emptyForm);
   const [invoiceLookup, setInvoiceLookup] = useState(null);
   const [invoiceAttempt, setInvoiceAttempt] = useState(0);

   const { unitCost, quantity, selectedCustomer, note, entityId } = selectedItems;
   const customerId = selectedCustomer?.customer_id;
   const lookupKey = `${accountID}:${userID}:${customerId}:${entityId}:${invoiceAttempt}`;
   const currentLookup = invoiceLookup?.key === lookupKey ? invoiceLookup : null;
   const customerProfileData = currentLookup?.profile;
   const invoicesUnavailable = Boolean(selectedCustomer && !customerProfileData);
   // The business is picked for the user when the client's open invoices point to one.
   const business = usePreferredPaymentEntity(customerId);
   const currentUser = customerData.teamMembersList?.activeUserData?.activeUsers?.find(user => user.user_id === userID) ?? null;

   useEffect(() => {
      if (customerId) setSelectedItems(prev => ({ ...prev, selectedTeamMember: currentUser }));
   }, [customerId, currentUser]);

   useEffect(() => {
      setInvoiceLookup(null);
      if (!customerId || !entityId) return;
      let active = true;
      const loadInvoices = async () => {
         try {
            const profile = await fetchCustomerProfileInformation(accountID, userID, customerId, token, entityId, 'invoices');
            const invoices = profileRows(profile?.customerInvoiceData, 'customerInvoices');
            if (profile?.status >= 400 || !invoices) {
               throw new Error(profile?.message || 'Missing invoice data.');
            }
            if (active) setInvoiceLookup({ key: lookupKey, profile: { ...profile, customerInvoiceData: { ...profile.customerInvoiceData, customerInvoices: invoices } } });
         } catch (error) {
            if (active) setInvoiceLookup({ key: lookupKey, error: error.message || 'Request failed.' });
         }
      };
      loadInvoices();
      return () => { active = false; };
   }, [accountID, userID, customerId, token, entityId, lookupKey]);

   const validatePayment = () => {
      if (!selectedItems.selectedCustomer) return 'Select a client.';
      if (!selectedItems.selectedInvoice && !selectedItems.holdAsPrepayment)
         return 'Select the invoice this payment applies to, or check "Hold as prepayment".';
      if (!selectedItems.formOfPayment) return 'Select a form of payment.';
      if (!isPositiveAmount(selectedItems.unitCost)) return positiveAmountMessage;
      if ((selectedItems.formOfPayment === 'Retainer' || selectedItems.formOfPayment === 'Prepayment') && !selectedItems.selectedRetainer)
         return 'Select the retainer/prepayment funding this payment.';
      return null;
   };

   const selectedRemaining = Number(selectedItems.selectedInvoice?.remaining_balance_on_invoice);
   const amountEntered = Math.abs(Number(selectedItems.unitCost)) || 0;
   const overpays = Boolean(selectedItems.selectedInvoice) && amountEntered > selectedRemaining && selectedRemaining > 0;

   const handleSubmit = async () => {
      if (submitting) return;
      const validationError = validatePayment();
      if (validationError) {
         setPostStatus({ status: 400, message: validationError });
         return;
      }

      setSubmitting(true);
      try {
         const dataToPost = formObjectForPaymentPost({ ...selectedItems, unitCost: amountMagnitude(selectedItems.unitCost) }, loggedInUser);
         const postedItem = await postNewPayment(dataToPost, accountID, userID, token);

         setPostStatus(postedItem);

         if (postedItem.status === 200) {
            setTimeout(() => setPostStatus(current => current === postedItem ? null : current), 6000);
            setSelectedItems(emptyForm());
            setCustomerData({ ...customerData, paymentsList: postedItem.paymentsList, invoicesList: postedItem.invoicesList, accountRetainersList: postedItem.accountRetainersList });
            try {
               window.dispatchEvent(new CustomEvent('payments:updated'));
            } catch (e) {
               // no-op
            }
         }
      } catch (error) {
         setPostStatus({ status: error?.response?.status || 500, message: apiErrorMessage(error, 'An error occurred while creating the payment.') });
      } finally {
         setSubmitting(false);
      }
   };

   return (
      <>
         <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2 }}>
            <InformationDialog dialogText={helpText} dialogTitle='Payment help' toolTipText={'Info'} buttonLocation={{ position: 'absolute', top: '1em', right: '1em', cursor: 'pointer' }} />

            <InitialSelectionOptions
               customerData={customerData}
               selectedItems={selectedItems}
               setSelectedItems={data => setSelectedItems(data)}
               customerProfileData={customerProfileData}
               initialState={initialState}
               invoicePickerDisabled={invoicesUnavailable}
               invoicePickerHint={invoicesUnavailable && !currentLookup?.error ? 'Loading invoices…' : undefined}
               preferredEntityId={business.preferredId}
               awaitingPreferredEntity={business.pending || Boolean(business.error)}
               page='Payment'
            >
               {business.error && !entityId && (
                  <Grid item xs={12}>
                     <LoadError
                        message={`The billing business for ${selectedCustomer?.display_name || 'this client'} could not be worked out. ${business.error} Retry, or choose the billing business.`}
                        onRetry={business.retry}
                     />
                  </Grid>
               )}
               {currentLookup?.error && (
                  <Grid item xs={12}>
                     <LoadError
                        message={`Invoices for ${selectedCustomer.display_name || 'this client'} could not be loaded. ${currentLookup.error}`}
                        onRetry={() => setInvoiceAttempt(n => n + 1)}
                     />
                  </Grid>
               )}
            </InitialSelectionOptions>

            <InvoiceConfirmation customerProfileData={customerProfileData} selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} />

            <PaymentOptions selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} />

            {customerProfileData && !selectedItems.selectedInvoice && (
               <FormControlLabel
                  control={
                     <Checkbox
                        checked={selectedItems.holdAsPrepayment}
                        onChange={e => setSelectedItems(prev => ({ ...prev, holdAsPrepayment: e.target.checked }))}
                     />
                  }
                  label='Hold this payment as a prepayment retainer'
               />
            )}

            {overpays && (
               <Stack spacing={1}>
                  <Alert severity={selectedItems.captureOverpayment ? 'info' : 'warning'}>
                     {`Amount exceeds the invoice remaining (${formatMoney(selectedRemaining)}).`}
                     {selectedItems.captureOverpayment
                        ? ` ${formatMoney(amountEntered - selectedRemaining)} will be held as a prepayment retainer.`
                        : ' Check the box below to bank the excess, or lower the amount.'}
                  </Alert>
                  <FormControlLabel
                     control={
                        <Checkbox
                           checked={selectedItems.captureOverpayment}
                           onChange={e => setSelectedItems(prev => ({ ...prev, captureOverpayment: e.target.checked }))}
                        />
                     }
                     label='Apply the remaining balance and hold the excess as a prepayment'
                  />
               </Stack>
            )}

            <Grid container spacing={2}>
               <Grid item xs={12}>
                  <TextField fullWidth value={note} variant='outlined' size='small' label='Optional note' onChange={e => setSelectedItems({ ...selectedItems, note: e.target.value })} />
               </Grid>
            </Grid>

            <Stack spacing={2}>
               <Typography>Total: {formatMoney(quantity * (Math.abs(Number(unitCost)) || 0))}</Typography>
            </Stack>

            <Box sx={{ mt: 2 }}>
               {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
               <FormActions primaryLabel='Save payment' primaryType='button' onPrimary={handleSubmit} primaryDisabled={invoicesUnavailable} busy={submitting} />
            </Box>
         </Box>
      </>
   );
}

const helpText = [
   `Select the client, then the invoice the payment applies to. The dropdown shows only the client's CURRENT statement — the newest invoice carries the full balance owed (older invoices were rolled into it), so there is normally exactly one to pick.`,
   `If the check references an older invoice number, still select the current invoice — the system applies the money to the current balance and records the referenced invoice number on the payment automatically.`,
   `The invoice number fills in automatically from your selection. Re-type it in the confirmation field to confirm you are applying the payment to the right statement.`,
   `If the client paid more than the current invoice's remaining balance, check "Apply the remaining balance and hold the excess as a prepayment": the invoice is paid in full and the excess is held as a prepayment retainer for a future bill. If the client has no open invoice, check "Hold this payment as a prepayment retainer" instead.`,
   `Optionally select a job to make a job-specific payment — this eases payment tracking per job and improves analytics.`
];
