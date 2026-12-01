import AdminAdjustment from '../../../../Components/AdminAdjustment';
import SentInvoiceNotice from '../../../../Components/SentInvoiceNotice';
import WriteOffDetails from '../DeleteTransaction/WriteOffDetails';
import React, { useState, useContext, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Button, Typography, Alert } from '@mui/material';
import InitialSelectionOptions from '../AddTransaction/FormSubComponents/InitialSelectionOptions';
import useFinancialSubmit, { writeOffDateError } from '../AddTransaction/FormSubComponents/useFinancialSubmit';
import { postEditWriteOff } from '../../../../Services/ApiCalls/PutCalls';
import WriteOffOptions from '../AddTransaction/FormSubComponents/WriteOffOptions';
import { formObjectForWriteOffPost } from '../../../../Services/SharedPostObjects/SharedPostObjects';
import dayjs from 'dayjs';
import { savedDay } from '../../../../Components/Design/gridFormatters';
import { context } from '../../../../App';
import { formatTotal } from '../../../../Services/SharedFunctions';
import InvoiceDropWithInvoiceAmounts from '../../../../Components/InitialSelectionOptions/InitialSelectionForms/InvoiceDropWithInvoiceAmounts';
import JobDropWithCurrentCycleJobAmount from '../../../../Components/InitialSelectionOptions/InitialSelectionForms/JobDropWithCurrentCycleJobAmount';
import { SummaryCard } from '../../../../Components/Design/SummaryCard';
import { editCardFieldsSx } from '../../../WorkDescriptions/WorkDescriptionForms/EditWorkDescription/EditWorkDescription';

const initialState = {
   selectedCustomer: null,
   selectedInvoice: null,
   selectedJob: null,
   selectedTeamMember: null,
   writeoffReason: '',
   selectedDate: dayjs(),
   unitCost: 0,
   quantity: 1
};

function EditWriteOffForm({ customerData, setCustomerData, writeOffData }) {
   const navigate = useNavigate();
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = loggedInUser;

   const [postStatus, setPostStatus] = useState(null);
   const { submitting, submit } = useFinancialSubmit(setPostStatus);
   const [selectedItems, setSelectedItems] = useState(initialState);
   const { unitCost, quantity } = selectedItems;
   const {
      customersList: { activeCustomerData: { activeCustomers = [] } = {} } = {},
      accountJobsList: { activeJobData: { activeJobs = [] } = {} } = {},
      teamMembersList: { activeUserData: { activeUsers = [] } = {} } = {},
      invoicesList: { activeInvoiceData: { activeInvoices = [] } = {} } = {}
   } = { ...customerData };

   const { account_id, created_at, created_by_user_id, customer_id, customer_invoice_id, customer_job_id, note, transaction_type, writeoff_amount, writeoff_date, writeoff_id, writeoff_reason } =
      writeOffData || {};

   useEffect(() => {
      if (writeOffData) {
         setSelectedItems({
            ...selectedItems,
            entityId:writeOffData.billing_entity_id,
            entityLocked:true,
            accountID: account_id,
            selectedTeamMember: activeUsers.find(user => user.user_id === created_by_user_id),
            createdAt: created_at,
            writeoffReason: String(writeoff_reason),
            writeoffID: writeoff_id,
            selectedDate: savedDay(writeoff_date),
            unitCost: writeoff_amount,
            transactionType: transaction_type,
            selectedCustomer: activeCustomers.find(customer => customer.customer_id === customer_id),
            selectedInvoice: activeInvoices.find(invoice => invoice.customer_invoice_id === customer_invoice_id)
               || (customer_invoice_id ? { customer_invoice_id } : null),
            selectedJob: activeJobs.find(job => job.customer_job_id === customer_job_id),
            note
         });
      }
      // eslint-disable-next-line
   }, [writeOffData]);

   const handleSubmit = () => submit(async () => {
      const dataToPost = formObjectForWriteOffPost(selectedItems, loggedInUser);
      const postedItem = await postEditWriteOff(dataToPost, accountID, userID);

      setPostStatus(postedItem);

      if (postedItem.status === 200) {
         setTimeout(() => setPostStatus(null), 2000);
         setSelectedItems(initialState);
         setCustomerData({ ...customerData, writeOffsList: postedItem.writeOffsList, invoicesList: postedItem.invoicesList });
         navigate('/receivables/write-offs');
      }
   }, writeOffDateError(selectedItems));

   // A sent write-off cannot be edited, but its record stays readable below the notice.
   if (writeOffData?.sent_locked) {
      return (
         <Box sx={{ maxWidth: 720 }}>
            <SentInvoiceNotice row={writeOffData} />
            <WriteOffDetails
               writeoffID={writeoff_id}
               writeoffDate={writeoff_date}
               customerName={activeCustomers.find(customer => customer.customer_id === customer_id)?.display_name || writeOffData.customer_name}
               transactionID={writeOffData.transaction_id}
               invoiceID={customer_invoice_id}
               jobID={customer_job_id}
               writeoffAmount={writeoff_amount}
            />
         </Box>
      );
   }

   return (
      <>
         <SummaryCard label='Edit write-off' sx={{ maxWidth: 720, ...editCardFieldsSx }}>
            <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 3 }}>
               <InitialSelectionOptions
                  customerData={customerData}
                  setCustomerData={data => setCustomerData(data)}
                  selectedItems={selectedItems}
                  setSelectedItems={data => setSelectedItems(data)}
                  initialState={initialState}
                  page='WriteOff'
               >
                  <InvoiceDropWithInvoiceAmounts
                     customerData={customerData}
                     selectedItems={selectedItems}
                     setSelectedItems={data => setSelectedItems(data)}
                     dropDownPlaceholderText={'Select Prior Invoice'}
                     helperText={'For previously invoiced amounts, select an invoice with an outstanding invoice.'}
                  />
                  <JobDropWithCurrentCycleJobAmount
                     customerData={customerData}
                     selectedItems={selectedItems}
                     setSelectedItems={data => setSelectedItems(data)}
                     dropDownPlaceholderText={'Select Current Cycle Job'}
                     helperText={'For not yet invoiced amounts, select a job with an outstanding invoice.'}
                  />
               </InitialSelectionOptions>

               <WriteOffOptions selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} />

               <Typography>Total: {formatTotal(quantity * unitCost)}</Typography>

               <Box style={{ textAlign: 'center' }}>
                  <Button onClick={handleSubmit} disabled={submitting}>Submit</Button>
                  {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
               </Box>
            </Box>
         </SummaryCard>
      </>
   );
}

export default function EditWriteOff(props){return <AdminAdjustment><EditWriteOffForm {...props}/></AdminAdjustment>;}
