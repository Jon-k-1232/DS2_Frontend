import AdminAdjustment from '../../../../Components/AdminAdjustment';
import SentInvoiceNotice from '../../../../Components/SentInvoiceNotice';
import deleteConfirmation from './deleteConfirmation';
import useFinancialSubmit from '../AddTransaction/FormSubComponents/useFinancialSubmit';
import React, { useState, useContext, useEffect } from 'react';
import { Box, Button, Alert } from '@mui/material';
import ConfirmDialog from '../../../../Components/Dialogs/ConfirmDialog';
import WriteOffDetails from './WriteOffDetails';
import { deleteWriteOff } from '../../../../Services/ApiCalls/DeleteCalls';
import { formObjectForWriteOffPost } from '../../../../Services/SharedPostObjects/SharedPostObjects';
import { context } from '../../../../App';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';

const initialState = {
   writeoffID: null,
   writeoffDate: dayjs(),
   writeoffAmount: '',
   customerID: null,
   customerTransactionID: null,
   customerInvoiceID: null,
   customerJobID: null
};

function DeleteWriteOffForm({ customerData, setCustomerData, writeOffData }) {
   const navigate = useNavigate();
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = loggedInUser;

   const [selectedItems, setSelectedItems] = useState(initialState);
   const [postStatus, setPostStatus] = useState(null);
   const { submitting, submit } = useFinancialSubmit(setPostStatus);
   const [isConfirmationOpen, setIsConfirmationOpen] = useState(false);

   const { writeoffID, writeoffAmount, customerID, customerTransactionID, customerInvoiceID, customerJobID } = selectedItems || {};

   const activeCustomers = customerData?.customersList?.activeCustomerData?.activeCustomers || [];
   const activeJobs = customerData?.accountJobsList?.activeJobData?.activeJobs || [];

   const { writeoff_id, writeoff_date, writeoff_amount, transaction_type, customer_id, transaction_id, customer_invoice_id, customer_job_id } = writeOffData || {};

   useEffect(() => {
      if (writeoff_id) {
         setSelectedItems({
            ...initialState,
            writeoffID: writeoff_id,
            writeoffDate: dayjs(writeoff_date),
            writeoffAmount: writeoff_amount,
            transactionType: transaction_type,
            customerID: activeCustomers.find(customer => customer.customer_id === customer_id) || { customer_id, display_name: writeOffData.customer_name },
            customerTransactionID: transaction_id,
            customerInvoiceID: customer_invoice_id,
            customerJobID: activeJobs.find(job => job.customer_job_id === customer_job_id) || { customer_job_id }
         });
      }
      // eslint-disable-next-line
   }, [writeOffData, customerData]);

   const handleSubmit = () => {
      setIsConfirmationOpen(true);
   };

   // The dialog stays open (busy) until the request settles.
   const handleConfirmation = () => submit(async () => {
      try {
         const dataToPost = formObjectForWriteOffPost(selectedItems, loggedInUser);
         const postedItem = await deleteWriteOff(dataToPost, accountID, userID);

         setPostStatus(postedItem);

         if (postedItem.status === 200) {
            setTimeout(() => setPostStatus(null), 2000);
            setSelectedItems(initialState);
            setCustomerData({ ...customerData, writeOffsList: postedItem.writeOffsList, invoicesList: postedItem.invoicesList });
            navigate('/receivables/write-offs');
         }
      } finally {
         setIsConfirmationOpen(false);
      }
   });

   const handleCancel = () => {
      setIsConfirmationOpen(false);
   };

   const sentLocked = Boolean(writeOffData?.sent_locked);

   return (
      <>
         <Box sx={{ maxWidth: 720 }}>
            {sentLocked && <SentInvoiceNotice row={writeOffData} />}
            <WriteOffDetails
               writeoffID={writeoffID}
               writeoffDate={writeoff_date}
               customerName={customerID?.display_name}
               transactionID={customerTransactionID}
               invoiceID={customerInvoiceID}
               jobID={customerJobID?.customer_job_id}
               writeoffAmount={writeoffAmount}
            />

            <Box sx={{ my: '10px' }}>
               {!sentLocked && (
                  <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                     <Button variant='outlined' color='error' onClick={handleSubmit} disabled={submitting}>Delete write-off</Button>
                  </Box>
               )}
               {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
            </Box>

            {isConfirmationOpen && (
               <ConfirmDialog
                  title='Delete write-off'
                  description={deleteConfirmation('write-off', writeoffID, customerID?.display_name, customer_id, writeoffAmount, writeoff_date)}
                  confirmLabel='Delete write-off'
                  busy={submitting}
                  onCancel={handleCancel}
                  onConfirm={handleConfirmation}
               />
            )}
         </Box>
      </>
   );
}

export default function DeleteWriteOff(props){return <AdminAdjustment><DeleteWriteOffForm {...props}/></AdminAdjustment>;}
