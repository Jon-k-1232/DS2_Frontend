import RecurringWorkNotice from '../../../../Components/RecurringWorkNotice';
import SentInvoiceNotice from '../../../../Components/SentInvoiceNotice';
import deleteConfirmation from './deleteConfirmation';
import useFinancialSubmit from '../AddTransaction/FormSubComponents/useFinancialSubmit';
import React, { useState, useContext, useEffect } from 'react';
import { Box, Alert, Button } from '@mui/material';
import ConfirmDialog from '../../../../Components/Dialogs/ConfirmDialog';
import WorkEntryDetails from './WorkEntryDetails';
import { deleteChargeOrTimeTransaction } from '../../../../Services/ApiCalls/DeleteCalls';
import { formObjectForTransactionPost } from '../../../../Services/SharedPostObjects/SharedPostObjects';
import { context } from '../../../../App';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { calendarDay } from '../../../../Components/Design/gridFormatters';

const initialState = {
   transactionID: null,
   selectedDate: dayjs(),
   selectedCustomer: null,
   selectedJob: null,
   selectedTeamMember: null,
   detailedJobDescription: '',
   isTransactionBillable: null,
   isInAdditionToMonthlyCharge: null,
   unitCost: '',
   quantity: 1,
   transactionType: '',
   totalTransaction: '',
   customerInvoicesID: null,
   selectedRetainerID: null
};

export default function DeleteTimeOrCharge({ customerData, setCustomerData, transactionData }) {
   const navigate = useNavigate();
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = loggedInUser;

   const [selectedItems, setSelectedItems] = useState(initialState);
   const [postStatus, setPostStatus] = useState(null);
   const { submitting, submit } = useFinancialSubmit(setPostStatus);
   const [isConfirmationOpen, setIsConfirmationOpen] = useState(false);

   const {
      quantity,
      unitCost,
      transactionType,
      selectedCustomer,
      selectedJob,
      selectedTeamMember,
      detailedJobDescription,
      isTransactionBillable,
      isInAdditionToMonthlyCharge,
      totalTransaction
   } = selectedItems || {};

   const activeCustomers = customerData?.customersList?.activeCustomerData?.activeCustomers || [];
   const activeUsers = customerData?.teamMembersList?.activeUserData?.activeUsers || [];
   const activeJobs = customerData?.accountJobsList?.activeJobData?.activeJobs || [];

   const {
      transaction_id,
      customer_id,
      customer_job_id,
      detailed_work_description,
      is_excess_to_subscription,
      is_transaction_billable,
      logged_for_user_id,
      unit_cost,
      quantity: db_quantity,
      transaction_date,
      transaction_type,
      total_transaction,
      customer_invoice_id,
      retainer_id
   } = transactionData || {};

   useEffect(() => {
      if (transaction_id) {
         setSelectedItems({
            ...initialState,
            transactionID: transaction_id,
            // The record can arrive before the shared lookups. Its saved IDs
            // remain authoritative, including for inactive customers/jobs.
            selectedCustomer: activeCustomers.find(customer => customer.customer_id === customer_id) || { customer_id, display_name: transactionData.customer_name },
            selectedJob: activeJobs.find(job => job.customer_job_id === customer_job_id) || { customer_job_id },
            selectedTeamMember: activeUsers.find(user => user.user_id === logged_for_user_id) || { user_id: logged_for_user_id },
            isTransactionBillable: is_transaction_billable,
            detailedJobDescription: detailed_work_description,
            isInAdditionToMonthlyCharge: is_excess_to_subscription,
            unitCost: unit_cost,
            // Without this the page shows initialState's quantity (1) for every transaction.
            quantity: db_quantity ?? 1,
            totalTransaction: total_transaction,
            // The request sends this day: the saved calendar day the card shows, in every time zone.
            selectedDate: calendarDay(transaction_date),
            transactionType: transaction_type,
            customerInvoicesID: customer_invoice_id,
            selectedRetainerID: retainer_id || null
         });
      }
      // eslint-disable-next-line
   }, [transactionData, customerData]);

   const handleSubmit = () => {
      setIsConfirmationOpen(true);
   };

   // The dialog stays open (busy) until the request settles.
   const handleConfirmation = () => submit(async () => {
      try {
         const dataToPost = formObjectForTransactionPost(selectedItems, loggedInUser);
         const postedItem = await deleteChargeOrTimeTransaction(dataToPost, accountID, userID);

         setPostStatus(postedItem);

         if (postedItem.status === 200) {
            setSelectedItems(initialState);
            setCustomerData({ ...customerData, transactionsList: postedItem.transactionsList });
            // A retainer-sync warning needs to actually be readable — the
            // immediate navigate below used to yank the user to the list view
            // in the same tick, before they could ever see it.
            if (postedItem.warning) {
               setTimeout(() => {
                  setPostStatus(null);
                  navigate('/work/entries');
               }, 4000);
            } else {
               setTimeout(() => setPostStatus(null), 2000);
               navigate('/work/entries');
            }
         }
      } finally {
         setIsConfirmationOpen(false);
      }
   });

   const handleCancel = () => {
      setIsConfirmationOpen(false);
   };

   const deleteLabel = String(transaction_type || '').toUpperCase() === 'TIME' ? 'Delete time entry' : 'Delete charge';

   // A locked record stays readable below its notice; only the delete controls are withheld.
   let lockNotice = null;
   if (transactionData?.sent_locked) lockNotice = <SentInvoiceNotice row={transactionData} />;
   else if (transactionData?.recurring_plan_id) lockNotice = <RecurringWorkNotice planId={transactionData.recurring_plan_id} />;

   return (
      <>
         <Box sx={{ maxWidth: 720 }}>
            {lockNotice}
            <WorkEntryDetails
               transactionDate={transaction_date}
               customerName={selectedCustomer?.display_name}
               jobDescription={selectedJob?.job_description}
               detailedJobDescription={detailedJobDescription}
               teamMemberName={selectedTeamMember?.display_name}
               isInAdditionToMonthlyCharge={isInAdditionToMonthlyCharge}
               isTransactionBillable={isTransactionBillable}
               transactionType={transactionType}
               quantity={quantity}
               unitCost={unitCost}
               totalTransaction={totalTransaction}
            />

            <Box sx={{ my: '10px' }}>
               {!lockNotice && (
                  <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                     <Button variant='outlined' color='error' onClick={handleSubmit} disabled={submitting}>{deleteLabel}</Button>
                  </Box>
               )}
               {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
               {postStatus?.warning && (
                  <Alert severity='info' sx={{ mt: 1 }}>
                     {postStatus.warning}
                  </Alert>
               )}
            </Box>

            {isConfirmationOpen && (
               <ConfirmDialog
                  title={deleteLabel}
                  description={deleteConfirmation(transactionType?.toLowerCase() || 'transaction', transaction_id, selectedCustomer?.display_name, customer_id, totalTransaction, transaction_date)}
                  confirmLabel={deleteLabel}
                  busy={submitting}
                  onCancel={handleCancel}
                  onConfirm={handleConfirmation}
               />
            )}
         </Box>
      </>
   );
}
