import { shownAmount, isPositiveAmount, positiveAmountMessage } from '../../../../utils/moneyInput';
import { apiErrorMessage } from '../../../../Services/apiErrorMessage';
import ReceiptApplicationNotice from '../../../../Components/ReceiptApplicationNotice';
import SentInvoiceNotice from '../../../../Components/SentInvoiceNotice';
import React, { useState, useEffect, useContext } from 'react';
import { Grid, Box, Alert, TextField, Stack, Typography } from '@mui/material';
import FormActions from '../../../../Components/Design/FormActions';
import dayjs from 'dayjs';
import { savedDay } from '../../../../Components/Design/gridFormatters';
import { transactionDateError } from '../AddTransaction/FormSubComponents/useFinancialSubmit';
import { context } from '../../../../App';
import { useNavigate } from 'react-router-dom';
import cancelBack from '../../../Customer/CustomerForms/cancelBack';
import PaymentOptions from '../AddTransaction/FormSubComponents/PaymentOptions';
import InitialSelectionOptions from '../AddTransaction/FormSubComponents/InitialSelectionOptions';
import InvoiceConfirmation from '../AddTransaction/FormSubComponents/InvoiceConfirmation';
import { formObjectForPaymentPost, amountMagnitude } from '../../../../Services/SharedPostObjects/SharedPostObjects';
import { putEditPayment } from '../../../../Services/ApiCalls/PutCalls';
import { formatMoney } from '../../../../Components/Design/gridFormatters';

const initialState = {
   selectedDate: dayjs(),
   selectedCustomer: null,
   selectedInvoice: null,
   selectedJob: null,
   selectedRetainer: null,
   selectedTeamMember: null,
   isTransactionBillable: true,
   unitCost: 0,
   quantity: 1,
   formOfPayment: null,
   paymentReferenceNumber: '',
   invoiceNumber: '',
   foundInvoiceID: null,
   note: ''
};

export default function EditPayment({ customerData, setCustomerData, paymentData, customerProfileData }) {
   const navigate = useNavigate();
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = loggedInUser;

   const [saving, setSaving] = useState(false);
   const [postStatus, setPostStatus] = useState(null);
   const [selectedItems, setSelectedItems] = useState(initialState);

   const activeUsers = customerData?.teamMembersList?.activeUserData?.activeUsers || [];
   const {
      customersList: { activeCustomerData: { activeCustomers } = [] } = [],
      customerRetainerData: { customerRetainers } = [],
      customerJobData: { customerJobs } = [],
      customerInvoiceData: { customerInvoices } = []
   } = { ...customerData, ...customerProfileData };

   const { unitCost, quantity, invoiceNumber } = selectedItems;

   const {
      account_id,
      customer_id,
      customer_invoice_id,
      customer_job_id,
      form_of_payment,
      is_transaction_billable,
      note,
      payment_amount,
      payment_date,
      payment_id,
      payment_reference_number,
      retainer_id,
      created_by_user_id
   } = paymentData || {};

   useEffect(() => {
      if (paymentData && Object.keys(paymentData).length) {
         const invoiceObject = customerInvoices && customerInvoices.find(invoice => invoice.customer_invoice_id === customer_invoice_id);
         const invoiceNumber = invoiceObject?.invoice_number;

         setSelectedItems({
            ...selectedItems,
            entityId:paymentData.billing_entity_id,
            entityLocked:true,
            accountID: account_id,
            selectedCustomer: activeCustomers.find(customer => customer.customer_id === customer_id),
            selectedInvoice: invoiceObject,
            selectedRetainer: customerRetainers.find(retainer => retainer.retainer_id === retainer_id),
            selectedJob: customerJobs.find(job => job.customer_job_id === customer_job_id),
            selectedTeamMember: activeUsers.find(user => user.user_id === created_by_user_id)
               || (created_by_user_id ? { user_id: created_by_user_id, display_name: paymentData.created_by_user_name } : null),
            invoiceNumber: invoiceNumber,
            foundInvoiceID: invoiceNumber,
            formOfPayment: form_of_payment,
            isTransactionBillable: is_transaction_billable,
            note: note,
            // Saved payments are negative credits; the form deals only in positive amounts.
            unitCost: shownAmount(payment_amount),
            selectedDate: savedDay(payment_date),
            paymentID: payment_id,
            paymentReferenceNumber: payment_reference_number
         });
      }
      // eslint-disable-next-line
   }, [paymentData]);

   const handleSubmit = async () => {
      const dateError = transactionDateError(selectedItems);
      if (dateError) {
         setPostStatus({ status: 400, message: dateError });
         return;
      }
      // The field may be cleared while typing, but a blank, non-numeric or $0.00 amount must never reach the API.
      if (!isPositiveAmount(selectedItems.unitCost)) {
         setPostStatus({ status: 400, message: positiveAmountMessage });
         return;
      }
      const dataToPost = formObjectForPaymentPost({ ...selectedItems, unitCost: amountMagnitude(selectedItems.unitCost) }, loggedInUser);
      setSaving(true);
      let postedItem;
      try {
         postedItem = await putEditPayment(dataToPost, accountID, userID);
      } catch (error) {
         setPostStatus({ status: error?.response?.status || 500, message: apiErrorMessage(error, 'Unable to save payment.') });
         return;
      } finally {
         setSaving(false);
      }

      setPostStatus(postedItem);

      if (postedItem.status === 200) {
         setTimeout(() => setPostStatus(current => current === postedItem ? null : current), 2000);
         setSelectedItems(initialState);
         setCustomerData({ ...customerData, paymentsList: postedItem.paymentsList });
         navigate('/payments/receipts/legacy');
      }
   };

   if (paymentData?.receipt_id) return <ReceiptApplicationNotice receiptId={paymentData.receipt_id}/>;
   if (paymentData?.sent_locked) return <SentInvoiceNotice row={paymentData} />;

   return (
      <>
         <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2 }}>
            <InitialSelectionOptions
               customerData={customerData}
               selectedItems={selectedItems}
               setSelectedItems={data => setSelectedItems(data)}
               customerProfileData={customerProfileData}
               page='Payment'
            />

            <InvoiceConfirmation
               customerProfileData={customerProfileData}
               selectedItems={selectedItems}
               setSelectedItems={data => setSelectedItems(data)}
               invoiceConfirmationOverride={invoiceNumber}
            />

            <PaymentOptions selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} />

            <Grid container spacing={2}>
               <Grid item xs={12}>
                  <TextField fullWidth value={selectedItems.note ?? ''} variant='outlined' size='small' label='Optional note' onChange={e => setSelectedItems({ ...selectedItems, note: e.target.value })} />
               </Grid>
            </Grid>

            <Stack sx={{ marginTop: '10px' }}>
               <Typography>Total: {formatMoney(quantity * (Math.abs(Number(unitCost)) || 0))}</Typography>
            </Stack>

            <Box sx={{ mt: 2 }}>
               {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
               <FormActions busy={saving} onCancel={() => cancelBack(navigate, '/payments/receipts/legacy')} primaryLabel='Save payment' primaryType='button' onPrimary={handleSubmit} />
            </Box>
         </Box>
      </>
   );
}
