import ReceiptApplicationNotice from '../../../../Components/ReceiptApplicationNotice';
import SentInvoiceNotice from '../../../../Components/SentInvoiceNotice';
import useFinancialSubmit from '../AddTransaction/FormSubComponents/useFinancialSubmit';
import React, { useState, useContext, useEffect } from 'react';
import { Box, Alert, Button, Dialog, DialogTitle, DialogContent, DialogActions, Paper, Table, TableBody, TableCell, TableContainer, TableRow } from '@mui/material';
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

   const { paymentAmount, formOfPayment, isTransactionBillable, paymentDate, selectedCustomer, paymentReferenceNumber, invoiceNumber } = selectedItems || {};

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

   const handleConfirmation = () => submit(async () => {
      setIsConfirmationOpen(false);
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
   });

   const handleCancel = () => {
      setIsConfirmationOpen(false);
   };

   if (paymentData?.receipt_id && !readOnly) return <ReceiptApplicationNotice receiptId={paymentData.receipt_id}/>;

   const details = (
      <TableContainer component={Paper}>
         <Table>
            <TableBody>
               <TableRow>
                  <TableCell>Payment Date:</TableCell>
                  <TableCell>{paymentDate ? dayjs(paymentDate).format('MMMM DD, YYYY') : 'N/A'}</TableCell>
               </TableRow>
               <TableRow>
                  <TableCell>Client Name:</TableCell>
                  <TableCell>{selectedCustomer?.display_name || 'N/A'}</TableCell>
               </TableRow>
               <TableRow>
                  <TableCell>Is Transaction Billable:</TableCell>
                  <TableCell>{isTransactionBillable != null ? String(isTransactionBillable) : 'N/A'}</TableCell>
               </TableRow>
               <TableRow>
                  <TableCell>Payment on Invoice:</TableCell>
                  <TableCell>{invoiceNumber ?? 'N/A'}</TableCell>
               </TableRow>
               <TableRow>
                  <TableCell>Form of Payment:</TableCell>
                  <TableCell>{formOfPayment || 'N/A'}</TableCell>
               </TableRow>
               <TableRow>
                  <TableCell>Payment Reference Number:</TableCell>
                  <TableCell>{paymentReferenceNumber || 'N/A'}</TableCell>
               </TableRow>
               <TableRow>
                  <TableCell>Payment Amount:</TableCell>
                  <TableCell>{paymentAmount ?? 'N/A'}</TableCell>
               </TableRow>
            </TableBody>
         </Table>
      </TableContainer>
   );
   if (paymentData?.sent_locked) return <Box sx={{ width: 'fit-content' }}><SentInvoiceNotice row={paymentData} />{details}</Box>;
   if (readOnly) return <Box sx={{ width: 'fit-content' }}>{details}</Box>;

   return (
      <>
         <Box style={{ width: 'fit-content' }}>
            {details}

            <Box style={{ margin: '10px', textAlign: 'center' }}>
               <Button onClick={handleSubmit} disabled={submitting}>Delete Payment</Button>
               {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
            </Box>

            <Dialog open={isConfirmationOpen} onClose={handleCancel}>
               <DialogTitle>Confirmation</DialogTitle>
               <DialogContent>Are you sure you want to delete?</DialogContent>
               <DialogActions>
                  <Button onClick={handleCancel}>Cancel</Button>
                  <Button onClick={handleConfirmation} disabled={submitting} color='error'>
                     Delete
                  </Button>
               </DialogActions>
            </Dialog>
         </Box>
      </>
   );
}
