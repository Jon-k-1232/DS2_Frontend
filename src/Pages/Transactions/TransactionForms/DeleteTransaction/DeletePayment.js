import ReceiptApplicationNotice from '../../../../Components/ReceiptApplicationNotice';
import SentInvoiceNotice from '../../../../Components/SentInvoiceNotice';
import deleteConfirmation from './deleteConfirmation';
import useFinancialSubmit from '../AddTransaction/FormSubComponents/useFinancialSubmit';
import React, { useState, useContext, useEffect } from 'react';
import { Box, Alert, Button } from '@mui/material';
import ConfirmDialog from '../../../../Components/Dialogs/ConfirmDialog';
import { SummaryCard } from '../../../../Components/Design/SummaryCard';
import { DetailRows } from '../../../../Components/Design/DetailSection';
import { formatDate, formatMoney } from '../../../../Components/Design/gridFormatters';
import { deletePayment } from '../../../../Services/ApiCalls/DeleteCalls';
import { formObjectForPaymentPost } from '../../../../Services/SharedPostObjects/SharedPostObjects';
import { context } from '../../../../App';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';

const initialState = {
   paymentID: null,
   paymentDate: dayjs(),
   selectedCustomer: null,
   formOfPayment: '',
   isTransactionBillable: null,
   paymentAmount: '',
   paymentReferenceNumber: '',
   invoiceNumber: '',
   foundInvoiceID: null
};

export default function DeletePayment({ customerData, setCustomerData, paymentData, customerProfileData, readOnly = false }) {
   const navigate = useNavigate();
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = loggedInUser;

   const [selectedItems, setSelectedItems] = useState(initialState);
   const [postStatus, setPostStatus] = useState(null);
   const { submitting, submit } = useFinancialSubmit(setPostStatus);
   const [isConfirmationOpen, setIsConfirmationOpen] = useState(false);

   const activeCustomers = customerData?.customersList?.activeCustomerData?.activeCustomers || [];

   const { paymentAmount, formOfPayment, isTransactionBillable, selectedCustomer, paymentReferenceNumber, invoiceNumber } = selectedItems || {};

   const { customer_id, form_of_payment, is_transaction_billable, payment_amount, payment_date, payment_id, payment_reference_number, retainer_id, customer_invoice_id } = paymentData || {};

   useEffect(() => {
      if (payment_id) {
         // This block of code finds matching invoices based on user input to confirm and invoice exists.
         // The profile API returns the array under `customerInvoices` (same shape
         // bug InvoiceConfirmation had — the lookup always missed before).
         const { customerInvoices = [] } = customerProfileData?.customerInvoiceData || {};
         const invoiceObject = customerInvoices.find(invoice => invoice.customer_invoice_id === customer_invoice_id);
         const invoiceNumber = invoiceObject?.invoice_number ?? paymentData.invoice_number ?? paymentData.locked_invoice_number;

         setSelectedItems({
            ...initialState,
            paymentID: payment_id,
            selectedCustomer: activeCustomers.find(customer => customer.customer_id === customer_id) || { customer_id, display_name: paymentData.customer_name },
            formOfPayment: form_of_payment,
            isTransactionBillable: is_transaction_billable,
            paymentAmount: payment_amount,
            paymentDate: payment_date ? dayjs(payment_date) : null,
            paymentReferenceNumber: payment_reference_number,
            retainerID: retainer_id,
            invoiceNumber,
            foundInvoiceID: customer_invoice_id
         });
      }
      // eslint-disable-next-line
   }, [paymentData, customerData, customerProfileData]);

   const handleSubmit = () => {
      setIsConfirmationOpen(true);
   };

   // The dialog stays open (busy) until the request settles.
   const handleConfirmation = () => submit(async () => {
      try {
         const dataToPost = formObjectForPaymentPost(selectedItems, loggedInUser);
         const postedItem = await deletePayment(dataToPost, accountID, userID);

         setPostStatus(postedItem);

         if (postedItem.status === 200) {
            setTimeout(() => setPostStatus(null), 2000);
            setSelectedItems(initialState);
            setCustomerData({
               ...customerData,
               // Force the grid to refetch its paginated page (mutation responses
               // carry the full unpaginated list, which the grid can't page).
               paymentsList: null, invoicesList: postedItem.invoicesList });
            navigate('/payments/receipts/legacy');
         }
      } finally {
         setIsConfirmationOpen(false);
      }
   });

   const handleCancel = () => {
      setIsConfirmationOpen(false);
   };

   if (paymentData?.receipt_id && !readOnly) return <ReceiptApplicationNotice receiptId={paymentData.receipt_id}/>;

   const details = (
      <SummaryCard label='Payment details'>
         <DetailRows rows={[
            // The saved value is a calendar date, even when stored as a UTC-midnight timestamp.
            ['Payment date', payment_date ? formatDate(payment_date, { calendarDate: true }) : 'N/A'],
            ['Client name', selectedCustomer?.display_name || 'N/A'],
            ['Billable', isTransactionBillable],
            ['Payment on invoice', invoiceNumber ?? 'N/A'],
            ['Form of payment', formOfPayment || 'N/A'],
            ['Payment reference number', paymentReferenceNumber || 'N/A'],
            ['Payment amount', paymentAmount != null ? formatMoney(paymentAmount) : 'N/A']
         ]} />
      </SummaryCard>
   );
   if (paymentData?.sent_locked) return <Box sx={{ maxWidth: 720 }}><SentInvoiceNotice row={paymentData} />{details}</Box>;
   if (readOnly) return <Box sx={{ maxWidth: 720 }}>{details}</Box>;

   return (
      <>
         <Box sx={{ maxWidth: 720 }}>
            {details}

            <Box sx={{ my: '10px' }}>
               <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <Button variant='outlined' color='error' onClick={handleSubmit} disabled={submitting}>Delete payment</Button>
               </Box>
               {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
            </Box>

            {isConfirmationOpen && (
               <ConfirmDialog
                  title='Delete payment'
                  description={deleteConfirmation('payment', payment_id, selectedCustomer?.display_name, customer_id, paymentAmount, payment_date)}
                  confirmLabel='Delete payment'
                  busy={submitting}
                  onCancel={handleCancel}
                  onConfirm={handleConfirmation}
               />
            )}
         </Box>
      </>
   );
}
