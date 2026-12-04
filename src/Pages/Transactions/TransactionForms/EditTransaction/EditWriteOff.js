import { shownAmount, isCreditAmount, creditAmountMessage } from '../../../../utils/moneyInput';
import AdminAdjustment from '../../../../Components/AdminAdjustment';
import SentInvoiceNotice from '../../../../Components/SentInvoiceNotice';
import WriteOffDetails from '../DeleteTransaction/WriteOffDetails';
import React, { useState, useContext, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import cancelBack from '../../../Customer/CustomerForms/cancelBack';
import { Grid, Box, Typography, Alert } from '@mui/material';
import FormActions from '../../../../Components/Design/FormActions';
import InitialSelectionOptions from '../AddTransaction/FormSubComponents/InitialSelectionOptions';
import useFinancialSubmit, { writeOffDateError } from '../AddTransaction/FormSubComponents/useFinancialSubmit';
import { postEditWriteOff } from '../../../../Services/ApiCalls/PutCalls';
import WriteOffOptions from '../AddTransaction/FormSubComponents/WriteOffOptions';
import { formObjectForWriteOffPost } from '../../../../Services/SharedPostObjects/SharedPostObjects';
import dayjs from 'dayjs';
import { savedDay } from '../../../../Components/Design/gridFormatters';
import { context } from '../../../../App';
import { formatMoney } from '../../../../Components/Design/gridFormatters';
import InvoiceDropWithInvoiceAmounts from '../../../../Components/InitialSelectionOptions/InitialSelectionForms/InvoiceDropWithInvoiceAmounts';
import JobDropWithCurrentCycleJobAmount from '../../../../Components/InitialSelectionOptions/InitialSelectionForms/JobDropWithCurrentCycleJobAmount';
import { SummaryCard } from '../../../../Components/Design/SummaryCard';

const initialState = {
   selectedCustomer: null,
   selectedInvoice: null,
   selectedJob: null,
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
      invoicesList: { activeInvoiceData: { activeInvoices = [] } = {} } = {}
   } = { ...customerData };

   const { account_id, created_at, customer_id, customer_invoice_id, customer_job_id, note, transaction_type, writeoff_amount, writeoff_date, writeoff_id, writeoff_reason } =
      writeOffData || {};

   useEffect(() => {
      if (writeOffData) {
         setSelectedItems({
            ...selectedItems,
            entityId:writeOffData.billing_entity_id,
            entityLocked:true,
            accountID: account_id,
            createdAt: created_at,
            writeoffReason: String(writeoff_reason),
            writeoffID: writeoff_id,
            selectedDate: savedDay(writeoff_date),
            unitCost: shownAmount(writeoff_amount),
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
         setTimeout(() => setPostStatus(current => current === postedItem ? null : current), 2000);
         setSelectedItems(initialState);
         setCustomerData({ ...customerData, writeOffsList: postedItem.writeOffsList, invoicesList: postedItem.invoicesList });
         navigate('/receivables/write-offs');
      }
   }, writeOffDateError(selectedItems) || (!isCreditAmount(unitCost) && creditAmountMessage));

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
         <SummaryCard label='Edit write-off' sx={{ maxWidth: 720 }}>
            <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 3 }}>
               <InitialSelectionOptions
                  customerData={customerData}
                  setCustomerData={data => setCustomerData(data)}
                  selectedItems={selectedItems}
                  setSelectedItems={data => setSelectedItems(data)}
                  initialState={initialState}
                  page='WriteOff'
                  showTeamMember={false}
               >
                  <Grid item xs={12} sm={6}>
                     <InvoiceDropWithInvoiceAmounts
                        variant='outlined'
                        customerData={customerData}
                        selectedItems={selectedItems}
                        setSelectedItems={data => setSelectedItems(data)}
                        dropDownPlaceholderText={'Select prior invoice'}
                        helperText={'For previously invoiced amounts, select an invoice with an outstanding invoice.'}
                     />
                  </Grid>
                  <Grid item xs={12} sm={6}>
                     <JobDropWithCurrentCycleJobAmount
                        variant='outlined'
                        customerData={customerData}
                        selectedItems={selectedItems}
                        setSelectedItems={data => setSelectedItems(data)}
                        dropDownPlaceholderText={'Select current cycle job'}
                        helperText={'For not yet invoiced amounts, select a job with an outstanding invoice.'}
                     />
                  </Grid>
               </InitialSelectionOptions>

               <WriteOffOptions selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} />

               <Typography>Total: {formatMoney(quantity * Math.abs(unitCost))}</Typography>

               <Box>
                  {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
                  <FormActions onCancel={() => cancelBack(navigate, '/receivables/write-offs')} primaryLabel='Save write-off' primaryType='button' onPrimary={handleSubmit} busy={submitting} />
               </Box>
            </Box>
         </SummaryCard>
      </>
   );
}

export default function EditWriteOff(props){return <AdminAdjustment><EditWriteOffForm {...props}/></AdminAdjustment>;}
